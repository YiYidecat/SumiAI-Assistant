import { Injectable, signal } from '@angular/core';

@Injectable({
  providedIn: 'root',
})
export class RightSidebarService {
  /** Whether the current route has a right sidebar (shows mobile header toggle) */
  readonly hasSidebar = signal(false);

  /** Whether the right sidebar drawer is currently open on mobile viewports */
  readonly isOpen = signal(false);

  /** Whether the right sidebar column is expanded on desktop viewports */
  readonly desktopOpen = signal(true);

  toggle() {
    this.isOpen.update(v => !v);
  }

  setOpen(open: boolean) {
    this.isOpen.set(open);
  }

  toggleDesktop() {
    this.desktopOpen.update(v => !v);
  }

  setDesktopOpen(open: boolean) {
    this.desktopOpen.set(open);
  }

  setHasSidebar(has: boolean) {
    this.hasSidebar.set(has);
  }
}
