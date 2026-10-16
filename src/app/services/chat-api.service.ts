import { Observable } from 'rxjs';
import { ChatSession, StreamResponse } from '../models';

/**
 * Abstract contract for all chat-related backend operations.
 *
 * Active production implementation: `ChatRealApiService` (bound in `main.ts`).
 * `ChatMockService` is the in-memory development fallback — swap the binding
 * in `main.ts` to revert to mock mode.
 *
 * All view components depend ONLY on this abstract class — swapping the
 * implementation requires no changes at the component layer.
 *
 * API contract (SSE chunk shape):
 *   { id: string, content: string, done: boolean, error?: string }
 */
export abstract class ChatApiService {
  /**
   * Create a new chat session.
   * @param firstQuestion The user's opening message (used to derive the session title).
   */
  abstract createSession(firstQuestion: string): ChatSession;

  /**
   * Async variant of createSession that resolves with the definitive session
   * (with the real backend-generated ID). Preferred by pages that navigate
   * immediately after creating a session.
   */
  abstract createSessionAsync(firstQuestion: string): Promise<ChatSession>;

  /**
   * Send a user message and receive a streaming (SSE-style) response.
   * Each emission carries one chunk; the final emission has `done: true`.
   * @param sessionId  The target session ID.
   * @param content    The user's message text.
   * @param category   Optional document category filter (used by PP Documents Agent).
   */
  abstract sendMessage(
    sessionId: string,
    content: string,
    category?: string,
  ): Observable<StreamResponse>;

  /**
   * Retrieve a session by ID. Returns `undefined` if not found.
   */
  abstract getSession(sessionId: string): ChatSession | undefined;

  /**
   * Fetch a session from the backend when it is not in the local cache
   * (e.g. after a page refresh). Returns null if it does not exist.
   */
  abstract getSessionFromBackend(sessionId: string): Promise<ChatSession | null>;

  /**
   * Return all sessions (used by the sidebar history panel).
   */
  abstract getAllSessions(): ChatSession[];

  /**
   * Fetch all sessions from the backend and populate the local cache.
   */
  abstract loadAllSessionsFromBackend(): Promise<ChatSession[]>;

  /**
   * Permanently remove a session.
   */
  abstract deleteSession(sessionId: string): void;

  /**
   * Upload a file (PDF or TXT) to be stored server-side for the session.
   */
  abstract uploadFile(sessionId: string, file: File): Promise<void>;
}
