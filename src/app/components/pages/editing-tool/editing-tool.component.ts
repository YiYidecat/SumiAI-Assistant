import { Component, inject, signal, computed } from '@angular/core';
import { LandingContentService } from '../../../services/landing-content.service';
import { CarbonIconComponent } from '../../ui/carbon-icon/carbon-icon.component';
import { FileDropzoneComponent } from '../../ui/file-dropzone/file-dropzone.component';
import { NotificationService } from '../../../services/notification.service';

type EditingToolTab = 'settings' | 'history';

@Component({
  selector: 'app-editing-tool',
  standalone: true,
  templateUrl: './editing-tool.component.html',
  styleUrl: './editing-tool.component.css',
  imports: [CarbonIconComponent, FileDropzoneComponent],
})
export class EditingToolComponent {
  private readonly landingContent = inject(LandingContentService);
  private readonly notificationService = inject(NotificationService);

  content = this.landingContent.getEditingToolContent();
  activeTab: EditingToolTab = 'settings';
  analysisDepth = 34;
  makeShorter = false;

  // For input text and character count
  protected readonly inputText = signal<string>('');
  protected readonly inputCount = computed(() => this.inputText().length);

  onInput(event: Event): void {
    const target = event.target as HTMLTextAreaElement;
    this.inputText.set(target.value);
  }

  onSubmit(event: Event): void {
    event.preventDefault();
    this.onSend();
  }

  onSend(): void {
    this.notificationService.show('info', 'Editing tool content submitted (mock)');
  }

  selectTab(tab: EditingToolTab): void {
    this.activeTab = tab;
  }

  onAnalysisDepthChange(event: Event): void {
    const target = event.target as HTMLInputElement;
    this.analysisDepth = Number(target.value);
  }

  toggleMakeShorter(): void {
    this.makeShorter = !this.makeShorter;
  }

  onFileDrop(files: File[]) {
    if (files.length > 0) {
      alert(`File dropped in Editing Tool: ${files[0].name}`);
    }
  }
}
