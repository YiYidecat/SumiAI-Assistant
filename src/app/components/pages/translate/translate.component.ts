import { Component, ElementRef, inject, signal, ViewChild, OnInit, OnDestroy } from '@angular/core';
import { DecimalPipe } from '@angular/common';
import { LandingContentService } from '../../../services/landing-content.service';
import { CarbonIconComponent } from '../../ui/carbon-icon/carbon-icon.component';
import { IconModule, IconService } from 'carbon-components-angular';
import ArrowsHorizontal16 from '@carbon/icons/es/arrows--horizontal/16';
import CloudUpload32 from '@carbon/icons/es/cloud--upload/32';
import Close16 from '@carbon/icons/es/close/16';
import { RightSidebarService } from '../../../services/right-sidebar.service';

type TranslateTab = 'settings' | 'history';

interface FileEntry {
  id: string;
  file: File;
  progress: number;       // 0–100
  status: 'uploading' | 'done';
  fileType: string;       // e.g. "DOCX", "PDF"
}

@Component({
  selector: 'app-translate',
  standalone: true,
  templateUrl: './translate.component.html',
  styleUrl: './translate.component.css',
  imports: [CarbonIconComponent, IconModule, DecimalPipe],
})
export class TranslateComponent implements OnInit, OnDestroy {
  @ViewChild('fileInput') private fileInputRef!: ElementRef<HTMLInputElement>;

  private readonly landingContent = inject(LandingContentService);
  private readonly iconService = inject(IconService);
  readonly sidebarService = inject(RightSidebarService);

  constructor() {
    this.iconService.registerAll([ArrowsHorizontal16, CloudUpload32, Close16]);
  }

  ngOnInit(): void {
    this.sidebarService.setHasSidebar(true);
  }

  ngOnDestroy(): void {
    this.sidebarService.setHasSidebar(false);
    this.sidebarService.setOpen(false);
  }

  protected readonly content = this.landingContent.getTranslateContent();

  protected readonly activeTab = signal<TranslateTab>('settings');
  protected readonly inputLanguageId = signal<string>(this.content.defaultInputLanguageId);
  protected readonly outputLanguageId = signal<string>(this.content.defaultOutputLanguageId);
  protected readonly engineId = signal<string>(this.content.defaultEngineId);
  protected readonly fileEntries = signal<FileEntry[]>([]);
  protected readonly isDragOver = signal<boolean>(false);

  private dragCounter = 0;

  // ── Tabs ──────────────────────────────────────────────────────────────────

  selectTab(tab: TranslateTab): void {
    this.activeTab.set(tab);
  }

  // ── Language ──────────────────────────────────────────────────────────────

  swapLanguages(): void {
    const current = this.inputLanguageId();
    this.inputLanguageId.set(this.outputLanguageId());
    this.outputLanguageId.set(current);
  }

  onInputLanguageChange(event: Event): void {
    this.inputLanguageId.set((event.target as HTMLSelectElement).value);
  }

  onOutputLanguageChange(event: Event): void {
    this.outputLanguageId.set((event.target as HTMLSelectElement).value);
  }

  onEngineChange(event: Event): void {
    this.engineId.set((event.target as HTMLSelectElement).value);
  }

  // ── Dropzone click ────────────────────────────────────────────────────────

  onDropzoneClick(): void {
    this.fileInputRef.nativeElement.click();
  }

  onFileInputChange(event: Event): void {
    const input = event.target as HTMLInputElement;
    if (input.files && input.files.length > 0) {
      this.addFiles(Array.from(input.files));
      // Reset so selecting the same file again fires change event
      input.value = '';
    }
  }

  // ── Drag events (local only) ───────────────────────────────────────────────

  onDragEnter(event: DragEvent): void {
    event.preventDefault();
    event.stopPropagation();
    this.dragCounter++;
    this.isDragOver.set(true);
  }

  onDragLeave(event: DragEvent): void {
    event.preventDefault();
    event.stopPropagation();
    this.dragCounter--;
    if (this.dragCounter <= 0) {
      this.dragCounter = 0;
      this.isDragOver.set(false);
    }
  }

  onDragOver(event: DragEvent): void {
    event.preventDefault();
    event.stopPropagation();
  }

  onDrop(event: DragEvent): void {
    event.preventDefault();
    event.stopPropagation();
    this.dragCounter = 0;
    this.isDragOver.set(false);
    if (event.dataTransfer && event.dataTransfer.files.length > 0) {
      this.addFiles(Array.from(event.dataTransfer.files));
    }
  }

  // ── File management ────────────────────────────────────────────────────────

  removeEntry(id: string): void {
    this.fileEntries.update(entries => entries.filter(e => e.id !== id));
  }

  private addFiles(files: File[]): void {
    const newEntries: FileEntry[] = files.map(file => ({
      id: crypto.randomUUID(),
      file,
      progress: 0,
      status: 'uploading',
      fileType: this.getFileType(file),
    }));

    this.fileEntries.update(entries => [...entries, ...newEntries]);
    newEntries.forEach(entry => this.startFakeProgress(entry.id));
  }

  private startFakeProgress(id: string): void {
    const interval = setInterval(() => {
      this.fileEntries.update(entries =>
        entries.map(e => {
          if (e.id !== id || e.status === 'done') return e;

          const increment = Math.random() * 4 + 2; // 2–6% per tick
          const next = Math.min(e.progress + increment, 94);
          return { ...e, progress: next };
        })
      );

      // Check if we've hit the ceiling
      const entry = this.fileEntries().find(e => e.id === id);
      if (!entry || entry.status === 'done') {
        clearInterval(interval);
        return;
      }

      if (entry.progress >= 94) {
        clearInterval(interval);
        // Brief pause then complete
        setTimeout(() => {
          this.fileEntries.update(entries =>
            entries.map(e =>
              e.id === id ? { ...e, progress: 100, status: 'done' } : e
            )
          );
        }, 450);
      }
    }, 60);
  }

  private getFileType(file: File): string {
    const ext = file.name.split('.').pop()?.toUpperCase();
    return ext ?? 'FILE';
  }
}
