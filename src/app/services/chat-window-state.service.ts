import { Injectable, signal } from '@angular/core';

@Injectable({ providedIn: 'root' })
export class ChatWindowStateService {
  readonly isCollapsed = signal(false);

  collapse(): void {
    this.isCollapsed.set(true);
  }

  expand(): void {
    this.isCollapsed.set(false);
  }
}
