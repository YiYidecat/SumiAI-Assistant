import { Injectable } from '@angular/core';
import { Observable, interval } from 'rxjs';
import { take } from 'rxjs/operators';
import { ChatSession, ChatMessage, StreamResponse } from '../models';
import { ChatApiService } from './chat-api.service';

/**
 * In-memory mock implementation of ChatApiService.
 * Simulates word-by-word SSE streaming with a 50 ms interval.
 * Replace this binding in main.ts with a real HttpClient-based service
 * once the ITU backend is available.
 */
@Injectable({
  providedIn: 'root',
})
export class ChatMockService extends ChatApiService {
  private chatSessions: Map<string, ChatSession> = new Map();

  /**
   * Create a new chat session and persist it in memory
   */
  createSession(firstQuestion: string): ChatSession {
    const id = this.generateId();
    // Derive a readable title from the first question (truncate at 60 chars)
    const title = firstQuestion.length > 60
      ? firstQuestion.slice(0, 57) + '…'
      : firstQuestion;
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
   * Send a user message and receive a simulated word-by-word streaming response.
   * Each emitted StreamResponse carries a single word chunk (done: false),
   * followed by a final sentinel (done: true, content: '').
   */
  sendMessage(sessionId: string, userContent: string, category?: string): Observable<StreamResponse> {
    const session = this.chatSessions.get(sessionId);

    if (!session) {
      return new Observable(observer => {
        observer.next({ id: '', content: 'Session not found.', done: true, error: 'Session not found' });
        observer.complete();
      });
    }

    // Append user message
    const userMsg: ChatMessage = {
      id: this.generateId(),
      content: userContent,
      timestamp: new Date(),
      type: 'user',
    };
    session.messages.push(userMsg);
    session.updatedAt = new Date();

    // Build mock AI response text
    const responseText = this.getMockResponse(userContent);
    const words = responseText.split(' ');
    const responseId = this.generateId();

    return new Observable<StreamResponse>(observer => {
      let index = 0;

      const sub = interval(50).pipe(take(words.length + 1)).subscribe({
        next: () => {
          if (index < words.length) {
            // Emit word chunk (prepend space for all but first word)
            const chunk = index === 0 ? words[index] : ' ' + words[index];
            observer.next({ id: responseId, content: chunk, done: false });
            index++;
          } else {
            // Final: persist full AI message to session, then signal done
            const assistantMsg: ChatMessage = {
              id: responseId,
              content: responseText,
              timestamp: new Date(),
              type: 'assistant',
            };
            session.messages.push(assistantMsg);
            session.updatedAt = new Date();
            observer.next({ id: responseId, content: '', done: true });
            observer.complete();
          }
        },
        error: err => observer.error(err),
      });

      // Teardown: cancel interval if subscriber unsubscribes early
      return () => sub.unsubscribe();
    });
  }

  /**
   * Map a query to a mock response string.
   */
  private getMockResponse(query: string): string {
    const lower = query.toLowerCase();

    if (lower.includes('document') || lower.includes('latest')) {
      return 'Here are the latest documents currently under discussion at PP26: ' +
        'Document 1 — Proposal on ITU Strategic Plan 2024-2027 (C24/1), ' +
        'Document 2 — Amendment to the ITU Convention Article 8 (C24/2), ' +
        'Document 3 — Resolution on Bridging the Digital Divide (C24/3). ' +
        'These documents are open for contributions until the end of the plenary session.';
    }

    if (lower.includes('director') || lower.includes('candidate')) {
      return 'The following candidates have been nominated for ITU Director positions: ' +
        'Candidate A — Dr. Maria Chen, 20 years of experience in telecommunications policy, ' +
        'previously served as Deputy Director of the Radiocommunication Bureau. ' +
        'Candidate B — Mr. James Okonkwo, 15 years in digital infrastructure development, ' +
        'former Head of ICT at the African Union. ' +
        'Full biographies are available in document C24/Candidates.';
    }

    if (lower.includes('conference') || lower.includes('pp')) {
      return 'Past Plenipotentiary Conferences: ' +
        'PP-22 was held in Bucharest, Romania (26 Sep – 14 Oct 2022). ' +
        'PP-18 was held in Dubai, UAE (29 Oct – 16 Nov 2018). ' +
        'PP-14 was held in Busan, Republic of Korea (20 Oct – 7 Nov 2014). ' +
        'Official records and outcome documents are available on the ITU website under the PP section.';
    }

    if (lower.includes('markdown') || lower.includes('test')) {
      return `Here is a demonstration of the **Markdown capabilities** of the AI assistant:

### 1. Typography & Formatting
You can use *italic*, **bold**, and ~~strikethrough~~ text.
This is a [link to the ITU Website](https://www.itu.int).

### 2. Lists
- First bullet point
- Second bullet point
  - Nested point

1. First numbered item
2. Second numbered item

### 3. Data Presentation
| Document | Title | Status |
|---|---|---|
| C24/1 | Strategic Plan 2024-2027 | Draft |
| C24/2 | Budget Overview | Final |

### 4. Code Blocks & Quotes
> This is a blockquote. It is often used to highlight important text or quotes from official documents.

\`\`\`javascript
// Example of a code block
function greet() {
  console.log("Hello from ITU PP26!");
}
\`\`\``;
    }

    return 'Thank you for your question about "' + query + '". ' +
      'This is a simulated response from the ITU AI assistant. ' +
      'In the production version, this will be connected to a real backend that retrieves ' +
      'and synthesises information from official PP26 documents, resolutions, and contributions. ' +
      'Please try one of the example queries to see more specific mock responses.';
  }

  /**
   * Retrieve a session by ID (returns undefined if not found)
   */
  getSession(sessionId: string): ChatSession | undefined {
    return this.chatSessions.get(sessionId);
  }

  /**
   * Mock has no backend — resolves from the in-memory store (or null).
   */
  getSessionFromBackend(sessionId: string): Promise<ChatSession | null> {
    return Promise.resolve(this.chatSessions.get(sessionId) ?? null);
  }

  /**
   * Async variant of createSession (the mock ID is definitive immediately).
   */
  createSessionAsync(firstQuestion: string): Promise<ChatSession> {
    return Promise.resolve(this.createSession(firstQuestion));
  }

  /**
   * Get all sessions (for future sidebar history)
   */
  getAllSessions(): ChatSession[] {
    return Array.from(this.chatSessions.values());
  }

  /**
   * Mock has no backend — resolves from the in-memory store.
   */
  loadAllSessionsFromBackend(): Promise<ChatSession[]> {
    return Promise.resolve(this.getAllSessions());
  }

  /**
   * Delete a session
   */
  deleteSession(sessionId: string): void {
    this.chatSessions.delete(sessionId);
  }

  /**
   * No-op in mock mode (files are never uploaded anywhere).
   */
  uploadFile(_sessionId: string, _file: File): Promise<void> {
    return Promise.resolve();
  }

  /**
   * Generate a short unique ID
   */
  private generateId(): string {
    return `${Date.now()}-${Math.random().toString(36).substring(2, 11)}`;
  }
}
