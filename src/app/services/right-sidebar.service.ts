import { Injectable, signal } from '@angular/core';

@Injectable({
  providedIn: 'root',
})
export class RightSidebarService {
  /** Whether the current route has a right sidebar */
  readonly hasSidebar = signal(false);

  /** Whether the right sidebar drawer is currently open on mobile viewports */
  readonly isOpen = signal(false);

  toggle() {
    this.isOpen.update(v => !v);
  }

  setOpen(open: boolean) {
    this.isOpen.set(open);
  }

  setHasSidebar(has: boolean) {
    this.hasSidebar.set(has);
  }
}
