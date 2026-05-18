import { Injectable } from '@angular/core';
import { Observable, of, Subject } from 'rxjs';
import { delay, switchMap } from 'rxjs/operators';
import { ChatSession, StreamMessage, StreamResponse } from '../types/stream.types';

@Injectable({
  providedIn: 'root'
})
export class ChatMockService {
  private chatSessions: Map<string, ChatSession> = new Map();
  private responseSubject = new Subject<StreamResponse>();

  constructor() {
    this.initializeMockData();
  }

  private initializeMockData(): void {
    // Initialize with empty sessions for now
  }

  /**
   * Create a new chat session
   */
  createSession(title: string): ChatSession {
    const id = this.generateId();
    const session: ChatSession = {
      id,
      title,
      messages: [],
      createdAt: new Date(),
      updatedAt: new Date(),
    };
    this.chatSessions.set(id, session);
    return session;
  }

  /**
   * Send a message and get a mock response
   */
  sendMessage(sessionId: string, content: string): Observable<StreamResponse> {
    const session = this.chatSessions.get(sessionId);
    if (!session) {
      return of({
        id: '',
        content: 'Session not found',
        done: true,
        error: 'Session not found',
      });
    }

    // Add user message to session
    const userMessage: StreamMessage = {
      id: this.generateId(),
      content,
      timestamp: new Date(),
      type: 'user',
    };
    session.messages.push(userMessage);

    // Simulate streaming response
    const mockResponse = this.getMockResponse(content);
    return of({
      id: this.generateId(),
      content: mockResponse,
      done: true,
    }).pipe(delay(500));
  }

  /**
   * Get mock response based on query
   */
  private getMockResponse(query: string): string {
    const responses: Record<string, string> = {
      'find the latest documents under discussion': 'Here are the latest documents under discussion: [Mock Document 1], [Mock Document 2], [Mock Document 3]...',
      'list director candidates with biographies': 'Director Candidates:\n1. Candidate A - Experience: 20 years\n2. Candidate B - Experience: 15 years...',
      'provide links to past pp conferences': 'Past PP Conferences:\n- PP25 (2025): [Link]\n- PP24 (2024): [Link]\n- PP23 (2023): [Link]...',
    };

    const lowerQuery = query.toLowerCase();
    for (const [key, value] of Object.entries(responses)) {
      if (lowerQuery.includes(key.split(' ')[0])) {
        return value;
      }
    }

    return 'This is a mock response. Connect to a real backend for actual answers.';
  }

  /**
   * Get a session by ID
   */
  getSession(sessionId: string): ChatSession | undefined {
    return this.chatSessions.get(sessionId);
  }

  /**
   * Get all sessions
   */
  getAllSessions(): ChatSession[] {
    return Array.from(this.chatSessions.values());
  }

  /**
   * Delete a session
   */
  deleteSession(sessionId: string): void {
    this.chatSessions.delete(sessionId);
  }

  /**
   * Generate a unique ID
   */
  private generateId(): string {
    return `${Date.now()}-${Math.random().toString(36).substr(2, 9)}`;
  }
}
