import { Injectable, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';
import { ChatApiService } from './chat-api.service';
import { ChatSession, StreamResponse, ChatMessage } from '../models';

const API_BASE = '/api/v1/pp-docs';

/** Shape of session data returned by the backend */
interface BackendSession {
  id: string;
  title: string;
  messages: BackendMessage[];
  createdAt: string;
  updatedAt: string;
}

interface BackendMessage {
  id: string;
  content: string;
  type: 'user' | 'assistant';
  timestamp: string;
  sources?: any[];
}

/**
 * Real backend implementation of ChatApiService.
 * Connects to the FastAPI pp-docs-agent via Angular HttpClient (REST)
 * and native fetch + ReadableStream (POST-body SSE streaming).
 *
 * ACTIVE implementation of ChatApiService (bound in main.ts).
 *
 * To revert to the in-memory mock for local UI work, swap the binding in main.ts:
 *   { provide: ChatApiService, useExisting: ChatMockService }
 */
@Injectable({ providedIn: 'root' })
export class ChatRealApiService extends ChatApiService {
  private readonly http = inject(HttpClient);

  /** Local cache: sessionId → ChatSession */
  private sessionCache = new Map<string, ChatSession>();

  // ── ChatApiService interface ─────────────────────────────────────────────

  /**
   * Synchronous facade required by the abstract contract.
   * Immediately returns a placeholder session and kicks off an async
   * backend call to replace the temp ID with the real one.
   */
  createSession(firstQuestion: string): ChatSession {
    const tempId = `temp-${Date.now()}`;
    const placeholder: ChatSession = {
      id: tempId,
      title: firstQuestion.slice(0, 60),
      messages: [],
      createdAt: new Date(),
      updatedAt: new Date(),
    };
    this.sessionCache.set(tempId, placeholder);

    // Async upgrade: swap temp with real session from backend
    this.createSessionAsync(firstQuestion).then(real => {
      this.sessionCache.delete(tempId);
      this.sessionCache.set(real.id, real);
      placeholder.id        = real.id;
      placeholder.createdAt = real.createdAt;
      placeholder.updatedAt = real.updatedAt;
    });

    return placeholder;
  }

  /** Preferred async version — resolves with the real backend session ID */
  async createSessionAsync(firstQuestion: string): Promise<ChatSession> {
    const backend = await this.http
      .post<BackendSession>(
        `${API_BASE}/sessions`,
        { first_question: firstQuestion }
        // No manual headers — authInterceptor adds Bearer token automatically
      )
      .toPromise();
    const session = this._mapSession(backend!);
    this.sessionCache.set(session.id, session);
    return session;
  }

  /**
   * Send a user message and receive a streaming (SSE) response.
   * Uses the Fetch API + ReadableStream to support POST bodies,
   * since the native EventSource API only supports GET requests.
   */
  sendMessage(sessionId: string, content: string, category?: string): Observable<StreamResponse> {
    return new Observable<StreamResponse>(observer => {
      const url   = `${API_BASE}/sessions/${sessionId}/messages/stream`;
      // fetch() bypasses Angular HttpClient interceptors, so we read the
      // token directly from localStorage (same key AuthService uses)
      const token = localStorage.getItem('yiyicat_access_token');

      fetch(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({ content, category }),
      })
        .then(async response => {
          if (!response.ok || !response.body) {
            observer.next({ id: '', content: '', done: true, error: `HTTP ${response.status}` });
            observer.complete();
            return;
          }

          const reader  = response.body.getReader();
          const decoder = new TextDecoder();
          let   buffer  = '';

          while (true) {
            const { done, value } = await reader.read();
            if (done) break;

            buffer += decoder.decode(value, { stream: true });
            const lines = buffer.split('\n');
            buffer = lines.pop() ?? '';

            for (const line of lines) {
              if (line.startsWith('data: ')) {
                try {
                  const chunk: StreamResponse = JSON.parse(line.slice(6));
                  observer.next(chunk);
                  if (chunk.done) {
                    observer.complete();
                    return;
                  }
                } catch { /* ignore malformed SSE line */ }
              }
            }
          }
          observer.complete();
        })
        .catch(err => observer.error(err));
    });
  }

  getSession(sessionId: string): ChatSession | undefined {
    return this.sessionCache.get(sessionId);
  }

  /** Fetch a session from the backend (used when not in local cache, e.g. after page refresh) */
  async getSessionFromBackend(sessionId: string): Promise<ChatSession | null> {
    try {
      const backend = await this.http
        .get<BackendSession>(`${API_BASE}/sessions/${sessionId}`)
        .toPromise();
      if (!backend) return null;
      const session = this._mapSession(backend);
      this.sessionCache.set(session.id, session);
      return session;
    } catch {
      return null;
    }
  }

  getAllSessions(): ChatSession[] {
    return Array.from(this.sessionCache.values())
      .sort((a, b) => b.updatedAt.getTime() - a.updatedAt.getTime());
  }

  /** Fetch all sessions from backend and populate local cache */
  async loadAllSessionsFromBackend(): Promise<ChatSession[]> {
    try {
      const list = await this.http
        .get<BackendSession[]>(`${API_BASE}/sessions`)
        .toPromise();
      (list ?? []).forEach(b => {
        const s = this._mapSession(b);
        this.sessionCache.set(s.id, s);
      });
      return this.getAllSessions();
    } catch {
      return this.getAllSessions();
    }
  }

  deleteSession(sessionId: string): void {
    this.http.delete(`${API_BASE}/sessions/${sessionId}`).subscribe({
      error: () => {
        void this.loadAllSessionsFromBackend();
      },
    });
    this.sessionCache.delete(sessionId);
  }

  /** Upload a file (PDF or TXT) to be stored server-side for the session */
  async uploadFile(sessionId: string, file: File): Promise<void> {
    const formData = new FormData();
    formData.append('file', file);
    await this.http
      .post(`${API_BASE}/sessions/${sessionId}/files`, formData)
      .toPromise();
  }

  // ── Private helpers ─────────────────────────────────────────────────────
  private _mapSession(b: BackendSession): ChatSession {
    return {
      id:        b.id,
      title:     b.title,
      messages:  (b.messages ?? []).map(m => this._mapMessage(m)),
      createdAt: new Date(b.createdAt),
      updatedAt: new Date(b.updatedAt),
    };
  }

  private _mapMessage(m: BackendMessage): ChatMessage {
    return {
      id:        m.id,
      content:   m.content,
      type:      m.type,
      timestamp: new Date(m.timestamp),
      sources:   m.sources,
    };
  }
}
