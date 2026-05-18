import { Component, Input } from '@angular/core';
import { CarbonIconName } from '../../../types/ui.types';

@Component({
  selector: 'app-carbon-icon',
  standalone: true,
  templateUrl: './carbon-icon.component.html',
  styleUrl: './carbon-icon.component.css',
})
export class CarbonIconComponent {
  @Input({ required: true }) name!: CarbonIconName;
  @Input() size = 18;
  @Input() strokeWidth = 1.9;
}
