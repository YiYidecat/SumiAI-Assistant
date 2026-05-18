import { Component, ViewChild } from '@angular/core';
import { RouterOutlet } from '@angular/router';
import { SidebarComponent } from '../sidebar/sidebar.component';

@Component({
  selector: 'app-shell',
  standalone: true,
  imports: [RouterOutlet, SidebarComponent],
  templateUrl: './app-shell.component.html',
  styleUrl: './app-shell.component.css',
})
export class AppShellComponent {
  @ViewChild(SidebarComponent) sidebar?: SidebarComponent;

  openSidebar() {
    this.sidebar?.openDrawer();
  }

  /** Close the mobile sidebar when the user taps on the main content area */
  closeSidebarOnMainClick() {
    if (this.sidebar?.isMobileOpen()) {
      this.sidebar.closeDrawer();
    }
  }
}
