import { Component, inject } from '@angular/core';
import { RightSidebarService } from '../../../services/right-sidebar.service';

@Component({
  selector: 'app-history-toggle',
  standalone: true,
  template: `
    <button
      type="button"
      class="history-toggle-btn"
      aria-label="Toggle history panel"
      (click)="rightSidebar.toggleDesktop()"
    >
      <svg xmlns="http://www.w3.org/2000/svg" width="15" height="15" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" aria-hidden="true">
        <rect x="2" y="2.5" width="12" height="11" rx="1.5"></rect>
        <line x1="10" y1="2.5" x2="10" y2="13.5"></line>
      </svg>
      <span>History</span>
    </button>
  `,
  styles: [':host { display: inline-flex; }'],
})
export class HistoryToggleComponent {
  readonly rightSidebar = inject(RightSidebarService);
}
