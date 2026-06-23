import { Component, EventEmitter, HostListener, Output } from '@angular/core';
import { CommonModule } from '@angular/common';
import { CarbonIconComponent } from '../carbon-icon/carbon-icon.component';

@Component({
  selector: 'app-file-dropzone',
  standalone: true,
  imports: [CommonModule, CarbonIconComponent],
  templateUrl: './file-dropzone.component.html',
})
export class FileDropzoneComponent {
  @Output() fileDrop = new EventEmitter<File[]>();
  isDragging = false;
  private dragCounter = 0;

  @HostListener('window:dragover', ['$event'])
  onDragOver(event: DragEvent) {
    event.preventDefault();
    event.stopPropagation();
  }

  @HostListener('window:dragenter', ['$event'])
  onDragEnter(event: DragEvent) {
    event.preventDefault();
    event.stopPropagation();
    this.dragCounter++;
    this.isDragging = true;
  }

  @HostListener('window:dragleave', ['$event'])
  onDragLeave(event: DragEvent) {
    event.preventDefault();
    event.stopPropagation();
    this.dragCounter--;
    
    if (this.dragCounter === 0) {
        this.isDragging = false;
    }
  }

  @HostListener('window:drop', ['$event'])
  onDrop(event: DragEvent) {
    event.preventDefault();
    event.stopPropagation();
    this.dragCounter = 0;
    this.isDragging = false;

    if (event.dataTransfer && event.dataTransfer.files.length > 0) {
      const files = Array.from(event.dataTransfer.files);
      this.fileDrop.emit(files);
    }
  }
}
