import { Component, inject, signal, OnInit, OnDestroy } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { LandingContentService } from '../../../services/landing-content.service';
import { ChatApiService } from '../../../services/chat-api.service';
import { RightSidebarService } from '../../../services/right-sidebar.service';
import { ExampleQuery } from '../../../models';
import { CarbonIconComponent } from '../../ui/carbon-icon/carbon-icon.component';
import { FileDropzoneComponent } from '../../ui/file-dropzone/file-dropzone.component';
import { FileBadgeComponent } from '../../ui/file-badge/file-badge.component';
import { AutoResizeDirective } from '../../../directives/auto-resize.directive';
import { IconModule, IconService } from 'carbon-components-angular';
import { ConversationHistoryPanelComponent } from '../../ui/conversation-history-panel/conversation-history-panel.component';
import Add16 from '@carbon/icons/es/add/16';
import Microphone16 from '@carbon/icons/es/microphone/16';
import ChevronSortDown16 from '@carbon/icons/es/chevron--sort--down/16';

@Component({
  selector: 'app-chat-landing',
  standalone: true,
  imports: [FormsModule, CarbonIconComponent, IconModule, FileDropzoneComponent, FileBadgeComponent, AutoResizeDirective, ConversationHistoryPanelComponent],
  templateUrl: './chat-landing.component.html',
  styleUrl: './chat-landing.component.css',
})
export class ChatLandingComponent implements OnInit, OnDestroy {
  private readonly landingContent = inject(LandingContentService);
  private readonly chatApi = inject(ChatApiService);
  private readonly iconService = inject(IconService);
  private readonly router = inject(Router);
  readonly rightSidebar = inject(RightSidebarService);

  constructor() {
    this.iconService.registerAll([Add16, Microphone16, ChevronSortDown16]);
  }

  ngOnInit(): void {
    this.rightSidebar.setHasSidebar(true);
  }

  ngOnDestroy(): void {
    this.rightSidebar.setHasSidebar(false);
    this.rightSidebar.setOpen(false);
  }

  searchQuery = signal<string>('');
  content = this.landingContent.getChatLandingContent();

  /** Whether a session creation call is in-flight */
  readonly isSending = signal(false);

  onSend(): void {
    const query = this.searchQuery().trim();
    if (!query || this.isSending()) return;

    this.isSending.set(true);

    // Create the session on the real backend, then navigate with its real ID.
    // The first question is passed via queryParams — the conversation page
    // reads `initialMessage` and sends it automatically.
    this.chatApi
      .createSessionAsync(query)
      .then(session => {
        void this.router.navigate(['/ai-agent/chat', session.id], {
          queryParams: { initialMessage: query },
        });
      })
      .catch(err => {
        console.error('[ChatLanding] Failed to create session:', err);
        this.isSending.set(false);
      });
  }

  droppedFiles = signal<File[]>([]);

  selectExample(query: ExampleQuery): void {
    this.searchQuery.set(query.text);
    // Focus the input so the user can review/edit before sending
    setTimeout(() => {
      const input = document.getElementById('landing-input') as HTMLTextAreaElement | null;
      input?.focus();
      input?.dispatchEvent(new Event('input'));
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
}
