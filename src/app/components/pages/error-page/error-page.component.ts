import { Component, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { IconModule, IconService } from 'carbon-components-angular';
import Unplug32 from '@carbon/icons/es/unplug/32';

@Component({
  selector: 'app-error-page',
  standalone: true,
  imports: [RouterLink, IconModule],
  templateUrl: './error-page.component.html',
  styleUrl: './error-page.component.css',
})
export class ErrorPageComponent {
  private readonly iconService = inject(IconService);

  constructor() {
    this.iconService.registerAll([Unplug32]);
  }
}
