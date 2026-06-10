import { Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { LandingContentService } from '../../../services/landing-content.service';
import { ChatMockService } from '../../../services/chat-mock.service';
import { ExampleQuery } from '../../../models';
import { CarbonIconComponent } from '../../ui/carbon-icon/carbon-icon.component';
import { FileDropzoneComponent } from '../../ui/file-dropzone/file-dropzone.component';
import { FileBadgeComponent } from '../../ui/file-badge/file-badge.component';
import { AutoResizeDirective } from '../../../directives/auto-resize.directive';
import { IconModule, IconService } from 'carbon-components-angular';
import Add16 from '@carbon/icons/es/add/16';
import Microphone16 from '@carbon/icons/es/microphone/16';
import ChevronSortDown16 from '@carbon/icons/es/chevron--sort--down/16';

@Component({
  selector: 'app-chat-landing',
  standalone: true,
  imports: [FormsModule, CarbonIconComponent, IconModule, FileDropzoneComponent, FileBadgeComponent, AutoResizeDirective],
  templateUrl: './chat-landing.component.html',
  styleUrl: './chat-landing.component.css',
})
export class ChatLandingComponent {
  private readonly landingContent = inject(LandingContentService);
  private readonly chatMock = inject(ChatMockService);
  private readonly iconService = inject(IconService);
  private readonly router = inject(Router);

  constructor() {
    this.iconService.registerAll([Add16, Microphone16, ChevronSortDown16]);
  }

  searchQuery = signal<string>('');
  content = this.landingContent.getChatLandingContent();

  onSend(): void {
    const query = this.searchQuery().trim();
    if (!query) return;

    // Create a new session and navigate to the conversation page
    const session = this.chatMock.createSession(query);
    // Pass the first question via state so the conversation page can send it immediately
    void this.router.navigate(['/ai-agent/chat', session.id], {
      state: { firstQuestion: query },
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
