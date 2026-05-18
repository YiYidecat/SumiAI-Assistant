/**
 * Stream-related types for future SSE implementation
 */

export interface StreamMessage {
  id: string;
  content: string;
  timestamp: Date;
  type: 'user' | 'assistant';
}

export interface StreamResponse {
  id: string;
  content: string;
  done: boolean;
  error?: string;
}

export interface ChatSession {
  id: string;
  title: string;
  messages: StreamMessage[];
  createdAt: Date;
  updatedAt: Date;
}
