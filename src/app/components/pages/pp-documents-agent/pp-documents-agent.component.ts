import { Component, computed, inject, signal, OnInit, OnDestroy } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { LandingContentService } from '../../../services/landing-content.service';
import { CarbonIconComponent } from '../../ui/carbon-icon/carbon-icon.component';
import { FileDropzoneComponent } from '../../ui/file-dropzone/file-dropzone.component';
import { FileBadgeComponent } from '../../ui/file-badge/file-badge.component';
import { AutoResizeDirective } from '../../../directives/auto-resize.directive';
import { IconModule, IconService } from 'carbon-components-angular';
import { ChatApiService } from '../../../services/chat-api.service';
import { RightSidebarService } from '../../../services/right-sidebar.service';
import { ConversationHistoryPanelComponent } from '../../ui/conversation-history-panel/conversation-history-panel.component';
import Add16 from '@carbon/icons/es/add/16';
import Microphone16 from '@carbon/icons/es/microphone/16';

@Component({
  selector: 'app-pp-documents-agent',
  standalone: true,
  imports: [CommonModule, FormsModule, CarbonIconComponent, IconModule, FileDropzoneComponent, FileBadgeComponent, AutoResizeDirective, ConversationHistoryPanelComponent],
  templateUrl: './pp-documents-agent.component.html',
  styleUrl: './pp-documents-agent.component.css',
})
export class PpDocumentsAgentComponent implements OnInit, OnDestroy {
  private readonly landingContent = inject(LandingContentService);
  private readonly iconService    = inject(IconService);
  private readonly router         = inject(Router);
  private readonly chatApi        = inject(ChatApiService);
  readonly rightSidebar           = inject(RightSidebarService);

  constructor() {
    this.iconService.registerAll([Add16, Microphone16]);
  }

  ngOnInit(): void {
    this.rightSidebar.setHasSidebar(true);
  }

  ngOnDestroy(): void {
    this.rightSidebar.setHasSidebar(false);
    this.rightSidebar.setOpen(false);
  }

  /** Page content injected via Content Service */
  readonly content = this.landingContent.getPpDocumentsAgentContent();

  /** Currently active filter tab; 'all' shows every card */
  readonly selectedTabId = signal<string>('all');

  /** Search query bound to the bottom search bar */
  readonly searchQuery = signal<string>('');
  readonly droppedFiles = signal<File[]>([]);

  /** Whether a session creation call is in-flight */
  readonly isSending = signal(false);

  /**
   * Derived list of example cards filtered by the active tab.
   * When 'all' is selected every card is shown regardless of its tabId.
   */
  readonly filteredCards = computed(() => {
    const tabId = this.selectedTabId();
    if (tabId === 'all') return this.content.exampleCards;
    return this.content.exampleCards.filter(card => card.tabId === tabId);
  });

  /** Activate a filter tab */
  selectTab(tabId: string): void {
    this.selectedTabId.set(tabId);
  }

  /** Fill the search bar with an example card's text */
  selectExample(text: string): void {
    this.searchQuery.set(text);
    setTimeout(() => {
      const input = document.getElementById('pp-docs-search-input') as HTMLTextAreaElement | null;
      input?.focus();
      input?.dispatchEvent(new Event('input'));
    });
  }

  /**
   * Handle form submission.
   * Creates a new RAG session on the backend and navigates to the conversation view.
   * The active filter tab is passed as the document category for RAG retrieval.
   */
  onSend(): void {
    const query = this.searchQuery().trim();
    if (!query || this.isSending()) return;

    this.isSending.set(true);

    this.chatApi
      .createSessionAsync(query)
      .then(session => {
        // Navigate to the chat conversation with the real session ID
        this.router.navigate(['/pp-documents-agent', 'chat', session.id], {
          queryParams: {
            initialMessage: query,
            category: this.selectedTabId() !== 'all' ? this.selectedTabId() : undefined,
          },
        });
      })
      .catch(err => {
        console.error('[PpDocumentsAgent] Failed to create session:', err);
        this.isSending.set(false);
      });
  }

  onFileDrop(files: File[]) {
    if (files.length > 0) {
      this.droppedFiles.update(current => [...current, ...files]);
    }
  }

  onFileSelected(event: Event) {
    const input = event.target as HTMLInputElement;
    if (input.files && input.files.length > 0) {
      const files = Array.from(input.files);
      this.droppedFiles.update(current => [...current, ...files]);
      input.value = '';
    }
  }

  removeFile(index: number) {
    this.droppedFiles.update(current => current.filter((_, i) => i !== index));
  }
}
