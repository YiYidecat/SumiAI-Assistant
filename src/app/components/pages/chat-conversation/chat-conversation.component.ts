import {
  Component,
  ElementRef,
  inject,
  OnDestroy,
  OnInit,
  signal,
  ViewChild,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';
import { Subscription } from 'rxjs';
import { ChatApiService } from '../../../services/chat-api.service';
import { AuthService } from '../../../services/auth.service';
import { LandingContentService } from '../../../services/landing-content.service';
import { NotificationService } from '../../../services/notification.service';
import { RightSidebarService } from '../../../services/right-sidebar.service';
import { ChatMessage, ChatSession, ExampleQuery, SourceDocument } from '../../../models';
import { CarbonIconComponent } from '../../ui/carbon-icon/carbon-icon.component';
import { FileDropzoneComponent } from '../../ui/file-dropzone/file-dropzone.component';
import { FileBadgeComponent } from '../../ui/file-badge/file-badge.component';
import { AutoResizeDirective } from '../../../directives/auto-resize.directive';
import { MarkdownPipe } from '../../../pipes/markdown.pipe';
import { IconModule, IconService } from 'carbon-components-angular';
import { ConversationHistoryPanelComponent } from '../../ui/conversation-history-panel/conversation-history-panel.component';
import Add16 from '@carbon/icons/es/add/16';
import Microphone16 from '@carbon/icons/es/microphone/16';
import ChevronSortDown16 from '@carbon/icons/es/chevron--sort--down/16';
import Copy16 from '@carbon/icons/es/copy/16';
import ThumbsDown16 from '@carbon/icons/es/thumbs-down/16';
import ThumbsUp16 from '@carbon/icons/es/thumbs-up/16';

/** A displayable message — may still be streaming */
interface DisplayMessage {
  id: string;
  type: 'user' | 'assistant';
  content: string;
  streaming: boolean;
  sources?: SourceDocument[];
}

@Component({
  selector: 'app-chat-conversation',
  standalone: true,
  imports: [
    FormsModule,
    CarbonIconComponent,
    FileDropzoneComponent,
    FileBadgeComponent,
    AutoResizeDirective,
    IconModule,
    MarkdownPipe,
    ConversationHistoryPanelComponent,
  ],
  templateUrl: './chat-conversation.component.html',
  styleUrl: './chat-conversation.component.css',
})
export class ChatConversationComponent implements OnInit, OnDestroy {
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly chatApi = inject(ChatApiService);
  private readonly auth = inject(AuthService);
  private readonly landingContent = inject(LandingContentService);
  private readonly notificationService = inject(NotificationService);
  private readonly iconService = inject(IconService);
  readonly rightSidebar = inject(RightSidebarService);

  @ViewChild('messagesEnd') messagesEndRef!: ElementRef<HTMLDivElement>;
  @ViewChild('chatInput') chatInputRef!: ElementRef<HTMLTextAreaElement>;

  session: ChatSession | null = null;
  messages = signal<DisplayMessage[]>([]);
  inputQuery = signal<string>('');
  isStreaming = signal<boolean>(false);

  /**
   * Optional document category filter for this conversation (set by
   * pp-documents-agent via queryParams). Applies to every message sent
   * in this conversation; empty string = full-library retrieval.
   */
  private category = '';

  exampleQueries: ExampleQuery[] = [];

  // File drag-and-drop state
  droppedFiles = signal<File[]>([]);

  private streamSub?: Subscription;
  private routeSub?: Subscription;

  constructor() {
    this.iconService.registerAll([Add16, Microphone16, ChevronSortDown16, Copy16, ThumbsDown16, ThumbsUp16]);
  }

  ngOnInit(): void {
    this.rightSidebar.setHasSidebar(true);
    this.routeSub = this.route.paramMap.subscribe(params => {
      const sessionId = params.get('sessionId') ?? '';
      if (!sessionId) return;

      // Capture the category filter for this conversation (pp-documents-agent
      // passes it via queryParams; absent = full-library retrieval)
      this.category = this.route.snapshot.queryParamMap.get('category') ?? '';

      // Cancel any active streaming subscription when switching sessions
      this.streamSub?.unsubscribe();
      this.isStreaming.set(false);

      // Try local cache first (fast path after just creating a session)
      const cached = this.chatApi.getSession(sessionId);
      if (cached) {
        this._initFromSession(cached);
      } else {
        // Fetch from backend (e.g. user navigated directly or refreshed page)
        this.chatApi.getSessionFromBackend(sessionId).then(session => {
          if (!session) {
            const fallbackBase = this.router.url.startsWith('/pp-documents-agent')
              ? '/pp-documents-agent'
              : '/ai-agent';
            void this.router.navigate([fallbackBase]);
            return;
          }
          this._initFromSession(session);
        });
      }
    });
  }

  private _initFromSession(session: ChatSession): void {
    this.session = session;

    // Load example queries for the right panel
    this.exampleQueries = this.landingContent.getChatLandingContent().exampleQueries;

    // Restore existing messages from session (e.g. after navigating back)
    const existing: DisplayMessage[] = session.messages.map(m => ({
      id: m.id,
      type: m.type,
      content: m.content,
      streaming: false,
      sources: m.sources,
    }));
    this.messages.set(existing);

    // First question arrives via queryParams (set by pp-documents-agent onSend)
    const firstQuestion = this.route.snapshot.queryParamMap.get('initialMessage') ?? '';
    if (firstQuestion && session.messages.length === 0) {
      this.sendMessage(firstQuestion);
    }
  }

  ngOnDestroy(): void {
    this.streamSub?.unsubscribe();
    this.routeSub?.unsubscribe();
    this.rightSidebar.setHasSidebar(false);
    this.rightSidebar.setOpen(false);
  }

  onSend(): void {
    const query = this.inputQuery().trim();
    if (!query || this.isStreaming()) return;
    this.inputQuery.set('');
    this.sendMessage(query);
    
    // Reset textarea height to initial state
    setTimeout(() => {
      if (this.chatInputRef?.nativeElement) {
        this.chatInputRef.nativeElement.dispatchEvent(new Event('input'));
      }
    }, 0);
  }

  selectExample(query: ExampleQuery): void {
    this.inputQuery.set(query.text);
    setTimeout(() => {
      this.chatInputRef?.nativeElement?.focus();
      this.chatInputRef?.nativeElement?.dispatchEvent(new Event('input'));
    });
  }

  onFileDrop(files: File[]) {
    if (files.length > 0) {
      this.droppedFiles.update(current => [...current, ...files]);
      this.uploadSelectedFiles(files);
    }
  }

  onFileSelected(event: Event) {
    const input = event.target as HTMLInputElement;
    if (input.files && input.files.length > 0) {
      const files = Array.from(input.files);
      this.droppedFiles.update(current => [...current, ...files]);
      this.uploadSelectedFiles(files);
      input.value = ''; // Reset file input selection
    }
  }

  private async uploadSelectedFiles(files: File[]) {
    if (!this.session?.id) return;
    for (const file of files) {
      try {
        await this.chatApi.uploadFile(this.session.id, file);
        this.notificationService.show('success', `File "${file.name}" uploaded successfully`);
      } catch (err: any) {
        this.notificationService.show('error', `Failed to upload "${file.name}": ${err.message || 'Unknown error'}`);
      }
    }
  }

  removeFile(index: number) {
    this.droppedFiles.update(current => current.filter((_, i) => i !== index));
  }

  startNewChat(): void {
    void this.router.navigate(['/ai-agent']);
  }

  // ── Feedback state ────────────────────────────────────────────────────────

  private readonly feedbackMap = new Map<string, { liked: boolean; disliked: boolean; copied: boolean }>();

  getFeedback(msgId: string): { liked: boolean; disliked: boolean; copied: boolean } {
    if (!this.feedbackMap.has(msgId)) {
      this.feedbackMap.set(msgId, { liked: false, disliked: false, copied: false });
    }
    return this.feedbackMap.get(msgId)!;
  }

  toggleLike(msgId: string): void {
    const fb = this.getFeedback(msgId);
    fb.liked = !fb.liked;
    if (fb.liked) fb.disliked = false;
  }

  toggleDislike(msgId: string): void {
    const fb = this.getFeedback(msgId);
    fb.disliked = !fb.disliked;
    if (fb.disliked) fb.liked = false;
  }

  async copyMessage(msgId: string, content: string): Promise<void> {
    try {
      await navigator.clipboard.writeText(content);
      const fb = this.getFeedback(msgId);
      fb.copied = true;
      setTimeout(() => { fb.copied = false; }, 1500);
    } catch {
      // Clipboard API unavailable — silent fail
    }
  }

  // ── Message streaming ────────────────────────────────────────────────────

  private sendMessage(content: string): void {
    if (!this.session) return;

    // Append user message immediately
    const userDisplayMsg: DisplayMessage = {
      id: `user-${Date.now()}`,
      type: 'user',
      content,
      streaming: false,
    };
    this.messages.update(msgs => [...msgs, userDisplayMsg]);

    // Append streaming assistant placeholder
    const assistantId = `assistant-${Date.now()}`;
    const assistantDisplayMsg: DisplayMessage = {
      id: assistantId,
      type: 'assistant',
      content: '',
      streaming: true,
    };
    this.messages.update(msgs => [...msgs, assistantDisplayMsg]);

    this.isStreaming.set(true);
    this.scrollToBottom();

    this.streamSub = this.chatApi.sendMessage(this.session.id, content, this.category || undefined).subscribe({
      next: (response) => {
        if (!response.done) {
          // Append chunk to the streaming assistant message
          this.messages.update(msgs =>
            msgs.map(m =>
              m.id === assistantId
                ? { ...m, content: m.content + response.content }
                : m
            )
          );
          this.scrollToBottom();
        } else if (response.error) {
          // Check for 401 — token expired, force logout
          if (response.error.includes('401') || response.error.includes('Unauthorized')) {
            this.notificationService.show('error', 'Session expired. Please sign in again.');
            this.auth.logout();
            return;
          }
          this.messages.update(msgs =>
            msgs.map(m =>
              m.id === assistantId
                ? { ...m, content: 'Sorry, something went wrong. Please try again.', streaming: false }
                : m
            )
          );
          this.isStreaming.set(false);
        } else {
          // Streaming complete — clear the streaming flag and store sources
          this.messages.update(msgs =>
            msgs.map(m =>
              m.id === assistantId
                ? {
                    ...m,
                    streaming: false,
                    sources: response.sources || m.sources,
                  }
                : m
            )
          );
          this.isStreaming.set(false);
          this.scrollToBottom();
        }
      },
      error: (err: any) => {
        // 401 from HttpClient (createSession etc.) — token expired
        if (err?.status === 401) {
          this.notificationService.show('error', 'Session expired. Please sign in again.');
          this.auth.logout();
          return;
        }
        this.notificationService.show('error', 'Failed to send message: ' + (err.message || 'Unknown error'));
        this.messages.update(msgs =>
          msgs.map(m =>
            m.id === assistantId
              ? { ...m, content: 'Sorry, something went wrong. Please try again.', streaming: false }
              : m
          )
        );
        this.isStreaming.set(false);
      },
    });
  }

  private scrollToBottom(): void {
    setTimeout(() => {
      this.messagesEndRef?.nativeElement?.scrollIntoView({ behavior: 'smooth' });
    }, 0);
  }
}
