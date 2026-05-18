import { Component, ElementRef, inject, signal, ViewChild } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ChatWindowStateService } from '../../services/chat-window-state.service';
import { LandingContentService } from '../../services/landing-content.service';
import { ExampleQuery } from '../../types/chat.types';
import { ButtonComponent } from '../ui/button.component';
import { CarbonIconComponent } from '../ui/carbon-icon/carbon-icon.component';
import { IconModule, IconService } from 'carbon-components-angular';
import Add16 from '@carbon/icons/es/add/16';
import Microphone16 from '@carbon/icons/es/microphone/16';
import ChevronSortDown16 from '@carbon/icons/es/chevron--sort--down/16';
import RequestQuote16 from '@carbon/icons/es/request-quote/16';

@Component({
  selector: 'app-chat-landing',
  standalone: true,
  imports: [CommonModule, FormsModule, ButtonComponent, CarbonIconComponent, IconModule],
  templateUrl: './chat-landing.component.html',
  styleUrl: './chat-landing.component.css',
})
export class ChatLandingComponent {
  private readonly chatWindowState = inject(ChatWindowStateService);
  private readonly landingContent = inject(LandingContentService);
  private readonly iconService = inject(IconService);

  constructor() {
    this.iconService.registerAll([Add16, Microphone16, ChevronSortDown16, RequestQuote16]);
  }

  searchQuery = signal<string>('');
  content = this.landingContent.getChatLandingContent();

  /** Controls the expanded / editing-tool-style layout */
  isFocused = false;

  @ViewChild('bottomInput') bottomInputRef!: ElementRef<HTMLInputElement>;

  onInputFocus(): void {
    if (!this.isFocused) {
      this.isFocused = true;
      setTimeout(() => {
        this.bottomInputRef?.nativeElement?.focus();
      });
    }
  }

  onInputBlur(): void {
    // Only collapse if textarea is empty
    if (!this.searchQuery()) {
      this.isFocused = false;
    }
  }

  onSend(): void {
    const query = this.searchQuery();
    if (query.trim()) {
      // Future: hand off to a chat orchestration service with SSE streaming.
      this.searchQuery.set('');
    }
  }

  selectExample(query: ExampleQuery): void {
    this.searchQuery.set(query.text);
    this.isFocused = true;
  }

  collapseChatWindow(): void {
    this.chatWindowState.collapse();
  }
}
