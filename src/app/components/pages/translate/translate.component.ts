import { Component, computed, inject, signal } from '@angular/core';
import { LandingContentService } from '../../../services/landing-content.service';
import { NotificationService } from '../../../services/notification.service';
import { CarbonIconComponent } from '../../ui/carbon-icon/carbon-icon.component';
import { FileDropzoneComponent } from '../../ui/file-dropzone/file-dropzone.component';
import { FileBadgeComponent } from '../../ui/file-badge/file-badge.component';
import { AutoResizeDirective } from '../../../directives/auto-resize.directive';
import { IconModule, IconService } from 'carbon-components-angular';
import Add16 from '@carbon/icons/es/add/16';
import ArrowsHorizontal16 from '@carbon/icons/es/arrows--horizontal/16';

type TranslateTab = 'settings' | 'history';

@Component({
  selector: 'app-translate',
  standalone: true,
  templateUrl: './translate.component.html',
  styleUrl: './translate.component.css',
  imports: [CarbonIconComponent, IconModule, FileDropzoneComponent, FileBadgeComponent, AutoResizeDirective],
})
export class TranslateComponent {
  private readonly landingContent = inject(LandingContentService);
  private readonly notificationService = inject(NotificationService);
  private readonly iconService = inject(IconService);

  constructor() {
    this.iconService.registerAll([Add16, ArrowsHorizontal16]);
  }

  protected readonly content = this.landingContent.getTranslateContent();

  protected readonly activeTab = signal<TranslateTab>('settings');
  protected readonly inputLanguageId = signal<string>(this.content.defaultInputLanguageId);
  protected readonly outputLanguageId = signal<string>(this.content.defaultOutputLanguageId);
  protected readonly engineId = signal<string>(this.content.defaultEngineId);
  protected readonly inputText = signal<string>('');
  protected readonly droppedFiles = signal<File[]>([]);

  protected readonly inputCount = computed(() => this.inputText().length);

  selectTab(tab: TranslateTab): void {
    this.activeTab.set(tab);
  }

  swapLanguages(): void {
    const current = this.inputLanguageId();
    this.inputLanguageId.set(this.outputLanguageId());
    this.outputLanguageId.set(current);
  }

  onInputLanguageChange(event: Event): void {
    const target = event.target as HTMLSelectElement;
    this.inputLanguageId.set(target.value);
  }

  onOutputLanguageChange(event: Event): void {
    const target = event.target as HTMLSelectElement;
    this.outputLanguageId.set(target.value);
  }

  onEngineChange(event: Event): void {
    const target = event.target as HTMLSelectElement;
    this.engineId.set(target.value);
  }

  onInput(event: Event): void {
    const target = event.target as HTMLTextAreaElement;
    this.inputText.set(target.value);
  }

  onFileDrop(files: File[]) {
    if (files.length > 0) {
      this.droppedFiles.update(current => [...current, ...files]);
    }
  }

  removeFile(index: number) {
    this.droppedFiles.update(current => current.filter((_, i) => i !== index));
  }

  onSubmit(event: Event): void {
    event.preventDefault();
    this.onSend();
  }

  onSend(): void {
    if (!this.inputText().trim()) {
      this.notificationService.show('error', 'Translation content is empty');
      return;
    }
    this.notificationService.show('success', `Translation started: ${this.inputLanguageId()} to ${this.outputLanguageId()} using ${this.engineId()}`);
  }
}
