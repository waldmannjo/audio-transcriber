// Tests for NotificationManager service
// Tests notification display, dismissal, and callback functionality

import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { 
  NotificationManagerImpl, 
  NotificationType,
  createNotificationManager 
} from './NotificationManager';

describe('NotificationManager', () => {
  let notificationManager: NotificationManagerImpl;

  beforeEach(() => {
    vi.clearAllMocks();
    vi.useFakeTimers();
    notificationManager = new NotificationManagerImpl();
  });

  afterEach(() => {
    notificationManager.dispose();
    vi.useRealTimers();
  });

  describe('showNotification', () => {
    it('should create and store a notification', () => {
      const id = notificationManager.showNotification({
        type: NotificationType.INFO,
        title: 'Test Title',
        message: 'Test message',
        duration: 5000
      });

      expect(id).toBeTruthy();
      
      const notifications = notificationManager.getActiveNotifications();
      expect(notifications).toHaveLength(1);
      expect(notifications[0].title).toBe('Test Title');
      expect(notifications[0].message).toBe('Test message');
      expect(notifications[0].type).toBe(NotificationType.INFO);
    });

    it('should auto-dismiss notification after duration', () => {
      const id = notificationManager.showNotification({
        type: NotificationType.INFO,
        title: 'Test Title',
        message: 'Test message',
        duration: 5000
      });

      expect(notificationManager.getActiveNotifications()).toHaveLength(1);

      // Fast-forward time
      vi.advanceTimersByTime(5000);

      expect(notificationManager.getActiveNotifications()).toHaveLength(0);
    });

    it('should not auto-dismiss notification with duration 0', () => {
      const id = notificationManager.showNotification({
        type: NotificationType.ERROR,
        title: 'Error Title',
        message: 'Error message',
        duration: 0
      });

      expect(notificationManager.getActiveNotifications()).toHaveLength(1);

      // Fast-forward time
      vi.advanceTimersByTime(10000);

      expect(notificationManager.getActiveNotifications()).toHaveLength(1);
    });

    it('should notify callbacks when notification is added', () => {
      const callback = vi.fn();
      notificationManager.onNotificationAdded(callback);

      const id = notificationManager.showNotification({
        type: NotificationType.INFO,
        title: 'Test Title',
        message: 'Test message'
      });

      expect(callback).toHaveBeenCalledWith(
        expect.objectContaining({
          id,
          title: 'Test Title',
          message: 'Test message',
          type: NotificationType.INFO
        })
      );
    });
  });

  describe('convenience methods', () => {
    it('should show error notification', () => {
      const id = notificationManager.showError('Error Title', 'Error message');

      const notifications = notificationManager.getActiveNotifications();
      expect(notifications).toHaveLength(1);
      expect(notifications[0].type).toBe(NotificationType.ERROR);
      expect(notifications[0].title).toBe('Error Title');
      expect(notifications[0].message).toBe('Error message');
      expect(notifications[0].duration).toBe(0); // Persistent
    });

    it('should show warning notification', () => {
      const id = notificationManager.showWarning('Warning Title', 'Warning message');

      const notifications = notificationManager.getActiveNotifications();
      expect(notifications).toHaveLength(1);
      expect(notifications[0].type).toBe(NotificationType.WARNING);
      expect(notifications[0].title).toBe('Warning Title');
      expect(notifications[0].message).toBe('Warning message');
      expect(notifications[0].duration).toBe(8000);
    });

    it('should show info notification', () => {
      const id = notificationManager.showInfo('Info Title', 'Info message');

      const notifications = notificationManager.getActiveNotifications();
      expect(notifications).toHaveLength(1);
      expect(notifications[0].type).toBe(NotificationType.INFO);
      expect(notifications[0].title).toBe('Info Title');
      expect(notifications[0].message).toBe('Info message');
      expect(notifications[0].duration).toBe(5000);
    });

    it('should show success notification', () => {
      const id = notificationManager.showSuccess('Success Title', 'Success message');

      const notifications = notificationManager.getActiveNotifications();
      expect(notifications).toHaveLength(1);
      expect(notifications[0].type).toBe(NotificationType.SUCCESS);
      expect(notifications[0].title).toBe('Success Title');
      expect(notifications[0].message).toBe('Success message');
      expect(notifications[0].duration).toBe(4000);
    });

    it('should include actions in notifications', () => {
      const action = {
        label: 'Retry',
        action: vi.fn(),
        primary: true
      };

      const id = notificationManager.showError('Error Title', 'Error message', [action]);

      const notifications = notificationManager.getActiveNotifications();
      expect(notifications[0].actions).toHaveLength(1);
      expect(notifications[0].actions![0].label).toBe('Retry');
      expect(notifications[0].actions![0].primary).toBe(true);
    });
  });

  describe('dismissNotification', () => {
    it('should dismiss specific notification', () => {
      const id1 = notificationManager.showInfo('Info 1', 'Message 1');
      const id2 = notificationManager.showInfo('Info 2', 'Message 2');

      expect(notificationManager.getActiveNotifications()).toHaveLength(2);

      notificationManager.dismissNotification(id1);

      const remaining = notificationManager.getActiveNotifications();
      expect(remaining).toHaveLength(1);
      expect(remaining[0].title).toBe('Info 2');
    });

    it('should notify callbacks when notification is removed', () => {
      const callback = vi.fn();
      notificationManager.onNotificationRemoved(callback);

      const id = notificationManager.showInfo('Test Title', 'Test message');
      notificationManager.dismissNotification(id);

      expect(callback).toHaveBeenCalledWith(id);
    });

    it('should clear timeout when notification is manually dismissed', () => {
      const clearTimeoutSpy = vi.spyOn(global, 'clearTimeout');

      const id = notificationManager.showInfo('Test Title', 'Test message');
      notificationManager.dismissNotification(id);

      expect(clearTimeoutSpy).toHaveBeenCalled();
    });

    it('should handle dismissing non-existent notification gracefully', () => {
      expect(() => {
        notificationManager.dismissNotification('non-existent-id');
      }).not.toThrow();
    });
  });

  describe('dismissAll', () => {
    it('should dismiss all notifications', () => {
      notificationManager.showInfo('Info 1', 'Message 1');
      notificationManager.showError('Error 1', 'Error message');
      notificationManager.showWarning('Warning 1', 'Warning message');

      expect(notificationManager.getActiveNotifications()).toHaveLength(3);

      notificationManager.dismissAll();

      expect(notificationManager.getActiveNotifications()).toHaveLength(0);
    });

    it('should notify callbacks for all dismissed notifications', () => {
      const callback = vi.fn();
      notificationManager.onNotificationRemoved(callback);

      const id1 = notificationManager.showInfo('Info 1', 'Message 1');
      const id2 = notificationManager.showError('Error 1', 'Error message');

      notificationManager.dismissAll();

      expect(callback).toHaveBeenCalledTimes(2);
      expect(callback).toHaveBeenCalledWith(id1);
      expect(callback).toHaveBeenCalledWith(id2);
    });
  });

  describe('getActiveNotifications', () => {
    it('should return notifications sorted by timestamp (newest first)', () => {
      const id1 = notificationManager.showInfo('First', 'Message 1');
      
      // Advance time slightly
      vi.advanceTimersByTime(100);
      
      const id2 = notificationManager.showInfo('Second', 'Message 2');

      const notifications = notificationManager.getActiveNotifications();
      expect(notifications).toHaveLength(2);
      expect(notifications[0].title).toBe('Second'); // Newest first
      expect(notifications[1].title).toBe('First');
    });

    it('should return empty array when no notifications', () => {
      const notifications = notificationManager.getActiveNotifications();
      expect(notifications).toHaveLength(0);
    });
  });

  describe('callback error handling', () => {
    it('should handle errors in notification added callbacks gracefully', () => {
      const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
      
      const faultyCallback = vi.fn().mockImplementation(() => {
        throw new Error('Callback error');
      });
      
      notificationManager.onNotificationAdded(faultyCallback);

      notificationManager.showInfo('Test', 'Message');

      expect(faultyCallback).toHaveBeenCalled();
      expect(consoleSpy).toHaveBeenCalledWith(
        'Error in notification added callback:',
        expect.any(Error)
      );

      consoleSpy.mockRestore();
    });

    it('should handle errors in notification removed callbacks gracefully', () => {
      const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
      
      const faultyCallback = vi.fn().mockImplementation(() => {
        throw new Error('Callback error');
      });
      
      notificationManager.onNotificationRemoved(faultyCallback);

      const id = notificationManager.showInfo('Test', 'Message');
      notificationManager.dismissNotification(id);

      expect(faultyCallback).toHaveBeenCalled();
      expect(consoleSpy).toHaveBeenCalledWith(
        'Error in notification removed callback:',
        expect.any(Error)
      );

      consoleSpy.mockRestore();
    });
  });

  describe('factory function', () => {
    it('should create NotificationManager instance', () => {
      const manager = createNotificationManager();
      expect(manager).toBeInstanceOf(NotificationManagerImpl);
      manager.dispose();
    });
  });

  describe('cleanup', () => {
    it('should dispose resources properly', () => {
      const clearTimeoutSpy = vi.spyOn(global, 'clearTimeout');
      
      notificationManager.showInfo('Test 1', 'Message 1');
      notificationManager.showInfo('Test 2', 'Message 2');

      expect(notificationManager.getActiveNotifications()).toHaveLength(2);

      notificationManager.dispose();

      expect(notificationManager.getActiveNotifications()).toHaveLength(0);
      expect(clearTimeoutSpy).toHaveBeenCalled();
    });
  });
});