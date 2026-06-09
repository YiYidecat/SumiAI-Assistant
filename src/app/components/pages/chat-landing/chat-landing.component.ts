import { Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { LandingContentService } from '../../../services/landing-content.service';
import { ChatMockService } from '../../../services/chat-mock.service';
import { ExampleQuery } from '../../../models';
import { CarbonIconComponent } from '../../ui/carbon-icon/carbon-icon.component';
import { FileDropzoneComponent } from '../../ui/file-dropzone/file-dropzone.component';
import { IconModule, IconService } from 'carbon-components-angular';
import Add16 from '@carbon/icons/es/add/16';
import Microphone16 from '@carbon/icons/es/microphone/16';
import ChevronSortDown16 from '@carbon/icons/es/chevron--sort--down/16';

@Component({
  selector: 'app-chat-landing',
  standalone: true,
  imports: [FormsModule, CarbonIconComponent, IconModule, FileDropzoneComponent],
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

  selectExample(query: ExampleQuery): void {
    this.searchQuery.set(query.text);
    // Focus the input so the user can review/edit before sending
    const input = document.getElementById('landing-input') as HTMLInputElement | null;
    input?.focus();
  }

  onFileDrop(files: File[]) {
    if (files.length > 0) {
      alert(`File dropped in Chat Landing: ${files[0].name}`);
    }
  }
}
