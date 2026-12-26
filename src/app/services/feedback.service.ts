import { Injectable, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';

export interface FeedbackPayload {
  tags: string[];
  text: string;
  page: string;
}

export interface FeedbackResult {
  id: string;
  created_at: string;
}

@Injectable({ providedIn: 'root' })
export class FeedbackService {
  private readonly http = inject(HttpClient);

  submit(payload: FeedbackPayload): Observable<FeedbackResult> {
    return this.http.post<FeedbackResult>('/api/v1/feedback', payload);
  }
}
