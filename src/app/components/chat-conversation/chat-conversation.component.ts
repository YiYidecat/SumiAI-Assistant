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
import { ChatMockService } from '../../services/chat-mock.service';
import { LandingContentService } from '../../services/landing-content.service';
import { ChatMessage, ChatSession, ExampleQuery } from '../../models';
import { CarbonIconComponent } from '../ui/carbon-icon/carbon-icon.component';
import { IconModule, IconService } from 'carbon-components-angular';
import Add16 from '@carbon/icons/es/add/16';
import Microphone16 from '@carbon/icons/es/microphone/16';
import ChevronSortDown16 from '@carbon/icons/es/chevron--sort--down/16';
import Edit16 from '@carbon/icons/es/edit/16';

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
  imports: [FormsModule, CarbonIconComponent, IconModule],
  templateUrl: './chat-conversation.component.html',
  styleUrl: './chat-conversation.component.css',
})
export class ChatConversationComponent implements OnInit, OnDestroy {
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly chatMock = inject(ChatMockService);
  private readonly landingContent = inject(LandingContentService);
  private readonly iconService = inject(IconService);

  @ViewChild('messagesEnd') messagesEndRef!: ElementRef<HTMLDivElement>;
  @ViewChild('chatInput') chatInputRef!: ElementRef<HTMLInputElement>;

  session: ChatSession | null = null;
  messages = signal<DisplayMessage[]>([]);
  inputQuery = signal<string>('');
  isStreaming = signal<boolean>(false);

  exampleQueries: ExampleQuery[] = [];

  private streamSub?: Subscription;

  constructor() {
    this.iconService.registerAll([Add16, Microphone16, ChevronSortDown16, Edit16]);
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
  }

  selectExample(query: ExampleQuery): void {
    this.inputQuery.set(query.text);
    setTimeout(() => this.chatInputRef?.nativeElement?.focus());
  }

  startNewChat(): void {
    void this.router.navigate(['/ai-agent']);
  }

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
      error: () => {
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
