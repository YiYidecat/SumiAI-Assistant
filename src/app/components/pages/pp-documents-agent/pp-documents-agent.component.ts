import { Component, computed, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { LandingContentService } from '../../../services/landing-content.service';
import { CarbonIconComponent } from '../../ui/carbon-icon/carbon-icon.component';
import { FileDropzoneComponent } from '../../ui/file-dropzone/file-dropzone.component';
import { FileBadgeComponent } from '../../ui/file-badge/file-badge.component';
import { AutoResizeDirective } from '../../../directives/auto-resize.directive';
import { IconModule, IconService } from 'carbon-components-angular';
import Add16 from '@carbon/icons/es/add/16';
import Microphone16 from '@carbon/icons/es/microphone/16';

@Component({
  selector: 'app-pp-documents-agent',
  standalone: true,
  imports: [CommonModule, FormsModule, CarbonIconComponent, IconModule, FileDropzoneComponent, FileBadgeComponent, AutoResizeDirective],
  templateUrl: './pp-documents-agent.component.html',
  styleUrl: './pp-documents-agent.component.css',
})
export class PpDocumentsAgentComponent {
  private readonly landingContent = inject(LandingContentService);
  private readonly iconService = inject(IconService);

  constructor() {
    this.iconService.registerAll([Add16, Microphone16]);
  }

  /** Page content injected via Content Service */
  readonly content = this.landingContent.getPpDocumentsAgentContent();

  /** Currently active filter tab; 'all' shows every card */
  readonly selectedTabId = signal<string>('all');

  /** Search query bound to the bottom search bar */
  readonly searchQuery = signal<string>('');
  readonly droppedFiles = signal<File[]>([]);

  /**
   * Derived list of example cards filtered by the active tab.
   * When 'all' is selected every card is shown regardless of its tabId.
   * Extensibility note: swap the inline filter with an API call here
   * when backend integration is ready.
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
   * TODO: wire up to the backend search / RAG API.
   */
  onSend(): void {
    const query = this.searchQuery().trim();
    if (!query) return;
    // console.log('[PpDocumentsAgent] onSend:', query);
    // Future: dispatch to a search service / navigate to results view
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
