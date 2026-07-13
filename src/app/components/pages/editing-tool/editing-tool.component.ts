import { Component, inject, signal, computed, OnInit, OnDestroy } from '@angular/core';
import { LandingContentService } from '../../../services/landing-content.service';
import { CarbonIconComponent } from '../../ui/carbon-icon/carbon-icon.component';
import { FileDropzoneComponent } from '../../ui/file-dropzone/file-dropzone.component';
import { FileBadgeComponent } from '../../ui/file-badge/file-badge.component';
import { AutoResizeDirective } from '../../../directives/auto-resize.directive';
import { NotificationService } from '../../../services/notification.service';
import { RightSidebarService } from '../../../services/right-sidebar.service';

type EditingToolTab = 'settings' | 'history';

@Component({
  selector: 'app-editing-tool',
  standalone: true,
  templateUrl: './editing-tool.component.html',
  styleUrl: './editing-tool.component.css',
  imports: [CarbonIconComponent, FileDropzoneComponent, FileBadgeComponent, AutoResizeDirective],
})
export class EditingToolComponent implements OnInit, OnDestroy {
  private readonly landingContent = inject(LandingContentService);
  private readonly notificationService = inject(NotificationService);
  readonly sidebarService = inject(RightSidebarService);

  content = this.landingContent.getEditingToolContent();
  activeTab: EditingToolTab = 'settings';
  analysisDepth = 34;
  makeShorter = false;

  // For input text and character count
  protected readonly inputText = signal<string>('');
  protected readonly inputCount = computed(() => this.inputText().length);
  protected readonly droppedFiles = signal<File[]>([]);

  ngOnInit(): void {
    this.sidebarService.setHasSidebar(true);
  }

  ngOnDestroy(): void {
    this.sidebarService.setHasSidebar(false);
    this.sidebarService.setOpen(false);
  }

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
      this.droppedFiles.update(current => [...current, ...files]);
    }
  }

  removeFile(index: number) {
    this.droppedFiles.update(current => current.filter((_, i) => i !== index));
  }
}
