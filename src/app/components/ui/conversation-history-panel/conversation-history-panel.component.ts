import {
  Component,
  Input,
  OnInit,
  signal,
  inject,
  output,
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { Router } from '@angular/router';
import { ChatRealApiService } from '../../../services/chat-real-api.service';
import { ChatSession } from '../../../models';

@Component({
  selector: 'app-conversation-history-panel',
  standalone: true,
  imports: [CommonModule],
  templateUrl: './conversation-history-panel.component.html',
  styleUrl: './conversation-history-panel.component.css',
})
export class ConversationHistoryPanelComponent implements OnInit {
  private readonly chatApi = inject(ChatRealApiService);
  private readonly router  = inject(Router);

  /** ID of the session currently open — highlighted in the list */
  @Input() currentSessionId?: string;

  readonly sessions  = signal<ChatSession[]>([]);
  readonly isLoading = signal(true);

  ngOnInit(): void {
    this.chatApi.loadAllSessionsFromBackend().then(list => {
      this.sessions.set(list);
      this.isLoading.set(false);
    });
  }

  navigateTo(session: ChatSession): void {
    if (session.id === this.currentSessionId) return;
    this.router.navigate(['/pp-documents-agent', 'chat', session.id]);
  }

  startNewChat(): void {
    this.router.navigate(['/pp-documents-agent']);
  }

  deleteSession(event: Event, session: ChatSession): void {
    event.stopPropagation();
    this.chatApi.deleteSession(session.id);
    this.sessions.update(list => list.filter(s => s.id !== session.id));
    // If deleting the current session, navigate back to landing
    if (session.id === this.currentSessionId) {
      this.router.navigate(['/pp-documents-agent']);
    }
  }

  /** Relative time label (Today, Yesterday, or date string) */
  relativeTime(date: Date): string {
    const d = new Date(date);
    const now = new Date();
    const diffMs = now.getTime() - d.getTime();
    const diffMin = Math.floor(diffMs / 60000);
    if (diffMin < 1)   return 'Just now';
    if (diffMin < 60)  return `${diffMin}m ago`;
    const diffH = Math.floor(diffMin / 60);
    if (diffH < 24)    return `${diffH}h ago`;
    const diffD = Math.floor(diffH / 24);
    if (diffD === 1)   return 'Yesterday';
    if (diffD < 7)     return `${diffD}d ago`;
    return d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
  }

  /** First message preview (truncated) */
  preview(session: ChatSession): string {
    const first = session.messages.find(m => m.type === 'user');
    if (!first) return '';
    return first.content.length > 80
      ? first.content.slice(0, 80) + '…'
      : first.content;
  }
}
