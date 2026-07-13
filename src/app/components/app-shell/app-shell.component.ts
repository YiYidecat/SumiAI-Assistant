import { Component, ViewChild, inject } from '@angular/core';
import { RouterOutlet } from '@angular/router';
import { SidebarComponent } from '../sidebar/sidebar.component';
import { NotificationModule } from 'carbon-components-angular';
import { NotificationService } from '../../services/notification.service';
import { RightSidebarService } from '../../services/right-sidebar.service';

@Component({
  selector: 'app-shell',
  standalone: true,
  imports: [RouterOutlet, SidebarComponent, NotificationModule],
  templateUrl: './app-shell.component.html',
  styleUrl: './app-shell.component.css',
})
export class AppShellComponent {
  @ViewChild(SidebarComponent) sidebar?: SidebarComponent;

  readonly rightSidebarService = inject(RightSidebarService);

  constructor(public notificationService: NotificationService) {}

  openSidebar() {
    this.sidebar?.openDrawer();
  }

  toggleRightSidebar() {
    this.rightSidebarService.toggle();
  }

  /** Close the mobile sidebar when the user taps on the main content area */
  closeSidebarOnMainClick() {
    if (this.sidebar?.isMobileOpen()) {
      this.sidebar.closeDrawer();
    }
    if (this.rightSidebarService.isOpen()) {
      this.rightSidebarService.setOpen(false);
    }
  }
}
