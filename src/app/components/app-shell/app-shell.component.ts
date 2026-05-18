import { Component, inject, ViewChild } from '@angular/core';
import { RouterOutlet } from '@angular/router';
import { ChatWindowStateService } from '../../services/chat-window-state.service';
import { SidebarComponent } from '../sidebar/sidebar.component';

@Component({
  selector: 'app-shell',
  standalone: true,
  imports: [RouterOutlet, SidebarComponent],
  templateUrl: './app-shell.component.html',
  styleUrl: './app-shell.component.css',
})
export class AppShellComponent {
  readonly chatWindowState = inject(ChatWindowStateService);

  @ViewChild(SidebarComponent) sidebar?: SidebarComponent;

  openSidebar() {
    this.sidebar?.openDrawer();
  }
}
