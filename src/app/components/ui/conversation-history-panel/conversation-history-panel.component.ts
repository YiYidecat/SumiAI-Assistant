import {
  Component,
  HostBinding,
  Input,
  OnDestroy,
  OnInit,
  effect,
  inject,
  signal,
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { Router, RouterLink, NavigationEnd } from '@angular/router';
import { filter, Subscription } from 'rxjs';
import { ChatApiService } from '../../../services/chat-api.service';
import { AuthService } from '../../../services/auth.service';
import { RightSidebarService } from '../../../services/right-sidebar.service';
import { ChatSession } from '../../../models';

@Component({
  selector: 'app-conversation-history-panel',
  standalone: true,
  imports: [CommonModule, RouterLink],
  templateUrl: './conversation-history-panel.component.html',
  styleUrl: './conversation-history-panel.component.css',
})
export class ConversationHistoryPanelComponent implements OnInit, OnDestroy {
  private readonly chatApi = inject(ChatApiService);
  private readonly router = inject(Router);
  readonly auth = inject(AuthService);
  readonly rightSidebar = inject(RightSidebarService);

  /** ID of the session currently open — highlighted in the list */
  @Input() currentSessionId?: string;

  readonly sessions = signal<ChatSession[]>([]);
  readonly isLoading = signal(false);

  private navSub?: Subscription;
  private loadSeq = 0;

  @HostBinding('class.history-host--desktop-closed')
  get desktopClosedClass(): boolean {
    return !this.rightSidebar.desktopOpen();
  }

  constructor() {
    effect(() => {
      if (this.auth.isLoggedIn()) {
        void this.loadSessions();
      } else {
        this.loadSeq++;
        this.sessions.set([]);
        this.isLoading.set(false);
      }
    }, { allowSignalWrites: true });
  }

  ngOnInit(): void {
    this.rightSidebar.setHasSidebar(true);
    this.navSub = this.router.events
      .pipe(filter((e): e is NavigationEnd => e instanceof NavigationEnd))
      .subscribe(() => {
        if (this.auth.isLoggedIn()) {
          void this.loadSessions();
        }
      });
  }

  ngOnDestroy(): void {
    this.navSub?.unsubscribe();
    this.loadSeq++;
    this.rightSidebar.setHasSidebar(false);
    this.rightSidebar.setOpen(false);
  }

  loadSessions(): Promise<void> {
    if (!this.auth.isLoggedIn()) return Promise.resolve();
    const seq = ++this.loadSeq;
    this.isLoading.set(true);
    return this.chatApi
      .loadAllSessionsFromBackend()
      .then(list => {
        if (seq !== this.loadSeq) return;
        this.sessions.set(list);
      })
      .catch(() => {})
      .finally(() => {
        if (seq === this.loadSeq) this.isLoading.set(false);
      });
  }

  private basePath(): string {
    return this.router.url.startsWith('/ai-agent') ? '/ai-agent' : '/pp-documents-agent';
  }

  navigateTo(session: ChatSession): void {
    this.rightSidebar.setOpen(false);
    if (session.id === this.currentSessionId) return;
    this.router.navigate([this.basePath(), 'chat', session.id]);
  }

  startNewChat(): void {
    this.rightSidebar.setOpen(false);
    this.router.navigate([this.basePath()]);
  }

  closeMobileDrawer(): void {
    this.rightSidebar.setOpen(false);
  }

  closePanel(): void {
    this.rightSidebar.setOpen(false);
    this.rightSidebar.setDesktopOpen(false);
  }

  deleteSession(event: Event, session: ChatSession): void {
    event.stopPropagation();
    this.chatApi.deleteSession(session.id);
    this.sessions.update(list => list.filter(s => s.id !== session.id));
    if (session.id === this.currentSessionId) {
      this.router.navigate([this.basePath()]);
    }
    // Reconcile with authoritative backend list (restores item if delete failed)
    setTimeout(() => {
      if (this.auth.isLoggedIn()) void this.loadSessions();
    }, 600);
  }

  /** Relative time label (Today, Yesterday, or date string) */
  relativeTime(date: Date): string {
    const d = new Date(date);
    if (isNaN(d.getTime())) return '';
    const now = new Date();
    const diffMs = now.getTime() - d.getTime();
    const diffMin = Math.floor(diffMs / 60000);
    if (diffMin < 1) return 'Just now';
    if (diffMin < 60) return `${diffMin}m ago`;
    const diffH = Math.floor(diffMin / 60);
    if (diffH < 24) return `${diffH}h ago`;
    const diffD = Math.floor(diffH / 24);
    if (diffD === 1) return 'Yesterday';
    if (diffD < 7) return `${diffD}d ago`;
    return d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
  }

  /** First message preview (truncated) */
  preview(session: ChatSession): string {
    const first = session.messages.find(m => m.type === 'user');
    if (!first) return session.title || '';
    return first.content.length > 80 ? first.content.slice(0, 80) + '…' : first.content;
  }
}
