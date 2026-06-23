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
import { ChatMockService } from '../../../services/chat-mock.service';
import { LandingContentService } from '../../../services/landing-content.service';
import { NotificationService } from '../../../services/notification.service';
import { ChatMessage, ChatSession, ExampleQuery } from '../../../models';
import { CarbonIconComponent } from '../../ui/carbon-icon/carbon-icon.component';
import { FileDropzoneComponent } from '../../ui/file-dropzone/file-dropzone.component';
import { FileBadgeComponent } from '../../ui/file-badge/file-badge.component';
import { AutoResizeDirective } from '../../../directives/auto-resize.directive';
import { MarkdownPipe } from '../../../pipes/markdown.pipe';
import { IconModule, IconService } from 'carbon-components-angular';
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
  ],
  templateUrl: './chat-conversation.component.html',
  styleUrl: './chat-conversation.component.css',
})
export class ChatConversationComponent implements OnInit, OnDestroy {
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly chatMock = inject(ChatMockService);
  private readonly landingContent = inject(LandingContentService);
  private readonly notificationService = inject(NotificationService);
  private readonly iconService = inject(IconService);

  @ViewChild('messagesEnd') messagesEndRef!: ElementRef<HTMLDivElement>;
  @ViewChild('chatInput') chatInputRef!: ElementRef<HTMLTextAreaElement>;

  session: ChatSession | null = null;
  messages = signal<DisplayMessage[]>([]);
  inputQuery = signal<string>('');
  isStreaming = signal<boolean>(false);

  exampleQueries: ExampleQuery[] = [];

  // File drag-and-drop state
  droppedFiles = signal<File[]>([]);

  private streamSub?: Subscription;

  constructor() {
    this.iconService.registerAll([Add16, Microphone16, ChevronSortDown16, Copy16, ThumbsDown16, ThumbsUp16]);
  }

  ngOnInit(): void {
    const sessionId = this.route.snapshot.paramMap.get('sessionId') ?? '';
    this.session = this.chatMock.getSession(sessionId) ?? null;

    // Guard: redirect to landing if session doesn't exist
    if (!this.session) {
      void this.router.navigate(['/ai-agent']);
      return;
    }

    // Load example queries for the right panel
    this.exampleQueries = this.landingContent.getChatLandingContent().exampleQueries;

    // Restore existing messages from session (e.g. after navigating back)
    const existing: DisplayMessage[] = this.session.messages.map(m => ({
      id: m.id,
      type: m.type,
      content: m.content,
      streaming: false,
    }));
    this.messages.set(existing);

    // If this is a brand-new session, the first question arrives via router state
    const nav = this.router.getCurrentNavigation();
    const firstQuestion: string =
      (nav?.extras?.state?.['firstQuestion'] as string | undefined) ??
      (history.state?.['firstQuestion'] as string | undefined) ??
      '';

    if (firstQuestion && this.session.messages.length === 0) {
      this.sendMessage(firstQuestion);
    }
  }

  ngOnDestroy(): void {
    this.streamSub?.unsubscribe();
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

    this.streamSub = this.chatMock.sendMessage(this.session.id, content).subscribe({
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
        } else {
          // Streaming complete — clear the streaming flag
          this.messages.update(msgs =>
            msgs.map(m =>
              m.id === assistantId ? { ...m, streaming: false } : m
            )
          );
          this.isStreaming.set(false);
          this.scrollToBottom();
        }
      },
      error: (err: any) => {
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
