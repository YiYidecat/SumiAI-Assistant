import { Injectable, signal } from '@angular/core';

export type NotificationType = 'success' | 'error' | 'warning' | 'info';

export interface AppNotification {
  id: string;
  type: NotificationType;
  title: string;
  message: string;
  timeoutId?: any;
}

@Injectable({
  providedIn: 'root'
})
export class NotificationService {
  // Signal containing the stack of active notifications
  readonly notifications = signal<AppNotification[]>([]);

  /**
   * Display a new toast notification.
   * New notifications are added to the top of the list.
   * Auto-dismisses after 5 seconds.
   */
  show(type: NotificationType, message: string): void {
    const id = `${Date.now()}-${Math.random().toString(36).substring(2, 9)}`;
    const title = this.getTitleForType(type);

    const timeoutId = setTimeout(() => {
      this.dismiss(id);
    }, 5000);

    const newNotification: AppNotification = {
      id,
      type,
      title,
      message,
      timeoutId
    };

    // Add to the top of the stack
    this.notifications.update(current => [newNotification, ...current]);
  }

  /**
   * Dismiss a specific notification by ID.
   */
  dismiss(id: string): void {
    this.notifications.update(current => {
      const target = current.find(n => n.id === id);
      if (target?.timeoutId) {
        clearTimeout(target.timeoutId);
      }
      return current.filter(n => n.id !== id);
    });
  }

  /**
   * Auto-generate a title based on the notification type.
   */
  private getTitleForType(type: NotificationType): string {
    switch (type) {
      case 'success': return 'Success';
      case 'error': return 'Error';
      case 'warning': return 'Warning';
      case 'info': return 'Info';
      default: return 'Notification';
    }
  }
}
