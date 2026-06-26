# ITU AI Platform - Backend Integration & Interface Alignment Guide

This guide is written for backend developers looking to integrate backend services with the Angular frontend. It details the project architecture, API contracts, local development proxy settings, and provides skeleton code for integrating streaming (Server-Sent Events) API endpoints.

---

## 1. Architectural Overview

The frontend is built using **Angular 18 (Standalone architecture)** with a clean separation of concerns:
- **View Layer (Components)**: Uses Angular Standalone Components and reactive Angular Signals to manage UI states and events.
- **Service Layer (Services)**: Standardizes communication through the abstract boundary `ChatApiService`. All UI components depend solely on this abstract boundary.
- **Mock Layer (Development Mock)**: Currently, the dependency injection system provides `ChatMockService` (which extends `ChatApiService`) for local development, simulating word-by-word streaming responses in-memory.

---

## 2. Core Service Contract: `ChatApiService`

The API contract is declared in `src/app/services/chat-api.service.ts`. It defines five core methods:

```typescript
export abstract class ChatApiService {
  // 1. Create a new chat session
  abstract createSession(firstQuestion: string): ChatSession;

  // 2. Send a user message and receive a streaming (SSE) response
  abstract sendMessage(
    sessionId: string,
    content: string,
    category?: string,
  ): Observable<StreamResponse>;

  // 3. Retrieve a single session by its ID
  abstract getSession(sessionId: string): ChatSession | undefined;

  // 4. Retrieve all historical chat sessions (for the sidebar panel)
  abstract getAllSessions(): ChatSession[];

  // 5. Delete a session permanently
  abstract deleteSession(sessionId: string): void;
}
```

The streaming response structure emitted by the `sendMessage` Observable is defined as:
```typescript
export interface StreamResponse {
  id: string;        // Unique message ID
  content: string;   // The text chunk received (recommended as incremental text to append)
  done: boolean;     // Sentinel flag indicating whether the stream has finished
  error?: string;    // Optional error message
}
```

---

## 3. Real Backend Integration Guide

To connect the frontend to your real backend services, create a concrete service class that extends `ChatApiService`. 

Below are two sample implementation skeletons tailored for common streaming API patterns: GET-based `EventSource` and POST-based `fetch` with `ReadableStream`.

### Option A: Using SSE (`EventSource`) for GET Streaming Endpoints
If your backend streaming API accepts `GET` requests with query parameters:

```typescript
import { Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';
import { ChatApiService } from './chat-api.service';
import { ChatSession, StreamResponse } from '../models';

@Injectable({
  providedIn: 'root'
})
export class ChatRealApiService extends ChatApiService {
  private readonly apiBase = '/api/v1/chat';

  constructor(private http: HttpClient) {
    super();
  }

  createSession(firstQuestion: string): ChatSession {
    // Generate a new session locally or make an HTTP call to synchronize with the backend
    return {
      id: Math.random().toString(36).substring(7),
      title: firstQuestion.substring(0, 60),
      messages: [],
      createdAt: new Date(),
      updatedAt: new Date()
    };
  }

  sendMessage(sessionId: string, content: string, category?: string): Observable<StreamResponse> {
    return new Observable<StreamResponse>(observer => {
      const url = `${this.apiBase}/stream?sessionId=${sessionId}&content=${encodeURIComponent(content)}${category ? `&category=${category}` : ''}`;
      const eventSource = new EventSource(url);

      eventSource.onmessage = (event) => {
        try {
          const data: StreamResponse = JSON.parse(event.data);
          observer.next(data);
          if (data.done) {
            eventSource.close();
            observer.complete();
          }
        } catch (err) {
          observer.error(err);
        }
      };

      eventSource.onerror = (error) => {
        observer.error(error);
        eventSource.close();
      };

      // Cleanup logic called upon RxJS unsubscription
      return () => {
        eventSource.close();
      };
    });
  }

  getSession(sessionId: string): ChatSession | undefined {
    // Fetch session details from the backend
    return undefined; 
  }

  getAllSessions(): ChatSession[] {
    // Fetch all sessions from the backend
    return [];
  }

  deleteSession(sessionId: string): void {
    // Delete session on the backend
  }
}
```

### Option B: Using `fetch` + `ReadableStream` for POST Streaming Endpoints (Recommended)
Since browser native `EventSource` does not support `POST` request bodies, chat APIs carrying JSON payloads are typically implemented via `POST`. You can read chunks incrementally using the following `fetch` structure wrapped in an RxJS `Observable`:

```typescript
import { Injectable } from '@angular/core';
import { Observable } from 'rxjs';
import { ChatApiService } from './chat-api.service';
import { ChatSession, StreamResponse } from '../models';

@Injectable({
  providedIn: 'root'
})
export class ChatRealApiService extends ChatApiService {
  private readonly apiBase = '/api/v1/chat';

  sendMessage(sessionId: string, content: string, category?: string): Observable<StreamResponse> {
    return new Observable<StreamResponse>(observer => {
      const controller = new AbortController();
      
      const runStream = async () => {
        try {
          const response = await fetch(`${this.apiBase}/messages/stream`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ sessionId, content, category }),
            signal: controller.signal
          });

          if (!response.body) {
            throw new Error('ReadableStream not supported by response');
          }

          const reader = response.body.getReader();
          const decoder = new TextDecoder('utf-8');
          let buffer = '';

          while (true) {
            const { value, done } = await reader.read();
            if (done) break;

            buffer += decoder.decode(value, { stream: true });
            
            // Handle SSE line splits (e.g. data: {...}\n\n)
            const lines = buffer.split('\n\n');
            buffer = lines.pop() || ''; // Hold trailing incomplete chunk in buffer

            for (const line of lines) {
              const cleanLine = line.replace(/^data:\s*/, '').trim();
              if (!cleanLine) continue;

              const data: StreamResponse = JSON.parse(cleanLine);
              observer.next(data);

              if (data.done) {
                observer.complete();
                return;
              }
            }
          }
          observer.complete();
        } catch (error) {
          observer.error(error);
        }
      };

      runStream();

      // Cancel network request if user navigates away or cancels stream
      return () => {
        controller.abort();
      };
    });
  }

  createSession(firstQuestion: string): ChatSession { return {} as any; }
  getSession(sessionId: string): ChatSession | undefined { return undefined; }
  getAllSessions(): ChatSession[] { return []; }
  deleteSession(sessionId: string): void {}
}
```

### Swapping Services in UI Components
Once the concrete service is ready, swap the injected reference in your components (e.g., `chat-conversation.component.ts` and `chat-landing.component.ts`):

Change:
```typescript
private readonly chatMock = inject(ChatMockService);
```
To:
```typescript
private readonly chatMock = inject(ChatRealApiService);
```
The view components will interact with your backend service seamlessly without requiring any additional code changes.

---

## 4. Local Development Proxy Setup (Angular Dev Proxy)

To avoid Cross-Origin Resource Sharing (CORS) errors when targeting your backend APIs running on a different port during local development:

1. Create a `proxy.conf.json` file in the root directory:
```json
{
  "/api": {
    "target": "http://localhost:8080",
    "secure": false,
    "changeOrigin": true,
    "logLevel": "debug"
  }
}
```
*(Replace `http://localhost:8080` with the actual host address of your local backend server)*

2. Reference the proxy configuration in `angular.json` under `projects` -> `pp26` -> `architect` -> `serve` -> `options`:
```json
"serve": {
  "builder": "@angular-devkit/build-angular:dev-server",
  "options": {
    "proxyConfig": "proxy.conf.json"
  },
  "configurations": {
    ...
  }
}
```

After configuration, running `npm start` will automatically proxy all frontend requests targeted at `/api/v1/...` to your local backend server at `http://localhost:8080/api/v1/...`.
