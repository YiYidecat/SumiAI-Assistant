import { Component, EventEmitter, Input, Output } from '@angular/core';
import { CommonModule } from '@angular/common';
import { CarbonIconComponent } from '../carbon-icon/carbon-icon.component';

@Component({
  selector: 'app-file-badge',
  standalone: true,
  imports: [CommonModule, CarbonIconComponent],
  templateUrl: './file-badge.component.html',
})
export class FileBadgeComponent {
  @Input({ required: true }) file!: File;
  @Output() remove = new EventEmitter<void>();

  get fileExtension(): string {
    const parts = this.file.name.split('.');
    return parts.length > 1 ? parts.pop()!.toUpperCase() : 'FILE';
  }
}
