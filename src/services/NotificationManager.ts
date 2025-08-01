// NotificationManager service for user notifications
// Handles displaying user-friendly error messages and notifications

export enum NotificationType {
  SUCCESS = 'success',
  INFO = 'info',
  WARNING = 'warning',
  ERROR = 'error'
}

export interface Notification {
  id: string;
  type: NotificationType;
  title: string;
  message: string;
  actions?: NotificationAction[];
  duration?: number; // in milliseconds, 0 means persistent
  timestamp: Date;
}

export interface NotificationAction {
  label: string;
  action: () => void;
  primary?: boolean;
}

export interface NotificationManager {
  showNotification(notification: Omit<Notification, 'id' | 'timestamp'>): string;
  showError(title: string, message: string, actions?: NotificationAction[]): string;
  showWarning(title: string, message: string, actions?: NotificationAction[]): string;
  showInfo(title: string, message: string, actions?: NotificationAction[]): string;
  showSuccess(title: string, message: string, actions?: NotificationAction[]): string;
  dismissNotification(id: string): void;
  dismissAll(): void;
  getActiveNotifications(): Notification[];
  onNotificationAdded(callback: (notification: Notification) => void): void;
  onNotificationRemoved(callback: (id: string) => void): void;
}

export class NotificationManagerImpl implements NotificationManager {
  private notifications: Map<string, Notification> = new Map();
  private notificationAddedCallbacks: ((notification: Notification) => void)[] = [];
  private notificationRemovedCallbacks: ((id: string) => void)[] = [];
  private timeouts: Map<string, NodeJS.Timeout> = new Map();
  private nextId = 1;

  showNotification(notification: Omit<Notification, 'id' | 'timestamp'>): string {
    const id = this.generateId();
    const fullNotification: Notification = {
      ...notification,
      id,
      timestamp: new Date()
    };

    this.notifications.set(id, fullNotification);
    this.notifyNotificationAdded(fullNotification);

    // Set auto-dismiss timer if duration is specified
    if (notification.duration && notification.duration > 0) {
      const timeout = setTimeout(() => {
        this.dismissNotification(id);
      }, notification.duration);
      this.timeouts.set(id, timeout);
    }

    return id;
  }

  showError(title: string, message: string, actions?: NotificationAction[]): string {
    return this.showNotification({
      type: NotificationType.ERROR,
      title,
      message,
      actions,
      duration: 0 // Errors are persistent by default
    });
  }

  showWarning(title: string, message: string, actions?: NotificationAction[]): string {
    return this.showNotification({
      type: NotificationType.WARNING,
      title,
      message,
      actions,
      duration: 8000 // 8 seconds
    });
  }

  showInfo(title: string, message: string, actions?: NotificationAction[]): string {
    return this.showNotification({
      type: NotificationType.INFO,
      title,
      message,
      actions,
      duration: 5000 // 5 seconds
    });
  }

  showSuccess(title: string, message: string, actions?: NotificationAction[]): string {
    return this.showNotification({
      type: NotificationType.SUCCESS,
      title,
      message,
      actions,
      duration: 4000 // 4 seconds
    });
  }

  dismissNotification(id: string): void {
    if (this.notifications.has(id)) {
      this.notifications.delete(id);
      this.notifyNotificationRemoved(id);

      // Clear timeout if it exists
      const timeout = this.timeouts.get(id);
      if (timeout) {
        clearTimeout(timeout);
        this.timeouts.delete(id);
      }
    }
  }

  dismissAll(): void {
    const ids = Array.from(this.notifications.keys());
    ids.forEach(id => this.dismissNotification(id));
  }

  getActiveNotifications(): Notification[] {
    return Array.from(this.notifications.values())
      .sort((a, b) => b.timestamp.getTime() - a.timestamp.getTime());
  }

  onNotificationAdded(callback: (notification: Notification) => void): void {
    this.notificationAddedCallbacks.push(callback);
  }

  onNotificationRemoved(callback: (id: string) => void): void {
    this.notificationRemovedCallbacks.push(callback);
  }

  private generateId(): string {
    return `notification-${this.nextId++}-${Date.now()}`;
  }

  private notifyNotificationAdded(notification: Notification): void {
    this.notificationAddedCallbacks.forEach(callback => {
      try {
        callback(notification);
      } catch (error) {
        console.error('Error in notification added callback:', error);
      }
    });
  }

  private notifyNotificationRemoved(id: string): void {
    this.notificationRemovedCallbacks.forEach(callback => {
      try {
        callback(id);
      } catch (error) {
        console.error('Error in notification removed callback:', error);
      }
    });
  }

  // Cleanup method for proper disposal
  dispose(): void {
    // Clear all timeouts
    this.timeouts.forEach(timeout => clearTimeout(timeout));
    this.timeouts.clear();
    
    // Clear notifications
    this.notifications.clear();
    
    // Clear callbacks
    this.notificationAddedCallbacks = [];
    this.notificationRemovedCallbacks = [];
  }
}

// Factory function for creating NotificationManager instances
export const createNotificationManager = (): NotificationManager => {
  return new NotificationManagerImpl();
};