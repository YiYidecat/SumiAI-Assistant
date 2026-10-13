/**
 * Chat domain models - Pure business entities without UI concerns
 */

export interface SourceDocument {
  doc_title: string;
  category?: string;
  source_file?: string;
  chunk_index?: number;
  score?: number;
}

export interface ChatMessage {
  id: string;
  content: string;
  timestamp: Date;
  type: 'user' | 'assistant';
  sources?: SourceDocument[];
}

// Alias for streaming context
export type StreamMessage = ChatMessage;

export interface ChatSession {
  id: string;
  title: string;
  messages: ChatMessage[];
  createdAt: Date;
  updatedAt: Date;
}

export interface StreamResponse {
  id: string;
  content: string;
  done: boolean;
  error?: string;
  sources?: SourceDocument[];
}
