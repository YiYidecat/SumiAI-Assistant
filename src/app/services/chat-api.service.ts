import { Observable } from 'rxjs';
import { ChatSession, StreamResponse } from '../models';

/**
 * Abstract contract for all chat-related backend operations.
 *
 * - Development: implemented by `ChatMockService` (in-memory, simulated SSE)
 * - Production:  will be implemented by a concrete `ChatApiService` that
 *   calls the real ITU backend via `HttpClient`.
 *
 * Components depend ONLY on this abstract class — swapping the implementation
 * requires no changes at the component layer.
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
   * Return all sessions (used by the sidebar history panel).
   */
  abstract getAllSessions(): ChatSession[];

  /**
   * Permanently remove a session.
   */
  abstract deleteSession(sessionId: string): void;
}
