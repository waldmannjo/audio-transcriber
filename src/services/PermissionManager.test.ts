// Tests for PermissionManager service
// Tests permission request handlers, status checking, and user guidance

import { describe, it, expect, beforeEach, afterEach, vi, Mock } from 'vitest';
import { 
  PermissionManagerImpl, 
  PermissionStatus, 
  PermissionType, 
  createPermissionManager 
} from './PermissionManager';

// Mock navigator APIs
const mockNavigator = {
  permissions: {
    query: vi.fn()
  },
  mediaDevices: {
    getUserMedia: vi.fn(),
    getDisplayMedia: vi.fn()
  },
  userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36'
};

// Mock window.isSecureContext
Object.defineProperty(window, 'isSecureContext', {
  writable: true,
  value: true
});

// Mock global navigator
Object.defineProperty(global, 'navigator', {
  writable: true,
  value: mockNavigator
});

describe('PermissionManager', () => {
  let permissionManager: PermissionManagerImpl;
  let mockPermissionQuery: Mock;
  let mockGetUserMedia: Mock;
  let mockGetDisplayMedia: Mock;

  beforeEach(() => {
    vi.clearAllMocks();
    
    mockPermissionQuery = mockNavigator.permissions.query as Mock;
    mockGetUserMedia = mockNavigator.mediaDevices.getUserMedia as Mock;
    mockGetDisplayMedia = mockNavigator.mediaDevices.getDisplayMedia as Mock;
    
    permissionManager = new PermissionManagerImpl();
  });

  afterEach(() => {
    permissionManager.dispose();
  });

  describe('checkPermissions', () => {
    it('should check all permission types', async () => {
      // Mock microphone permission as granted
      mockPermissionQuery.mockResolvedValue({ state: 'granted' });

      const permissions = await permissionManager.checkPermissions();

      expect(permissions).toHaveLength(3);
      expect(permissions[0].type).toBe(PermissionType.MICROPHONE);
      expect(permissions[1].type).toBe(PermissionType.DISPLAY_MEDIA);
      expect(permissions[2].type).toBe(PermissionType.SYSTEM_AUDIO);
    });

    it('should handle microphone permission granted', async () => {
      mockPermissionQuery.mockResolvedValue({ state: 'granted' });

      const permissions = await permissionManager.checkPermissions();
      const micPermission = permissions.find(p => p.type === PermissionType.MICROPHONE);

      expect(micPermission?.status).toBe(PermissionStatus.GRANTED);
      expect(micPermission?.message).toBe('Microphone access granted');
      expect(micPermission?.guidance).toBeUndefined();
    });

    it('should handle microphone permission denied', async () => {
      mockPermissionQuery.mockResolvedValue({ state: 'denied' });

      const permissions = await permissionManager.checkPermissions();
      const micPermission = permissions.find(p => p.type === PermissionType.MICROPHONE);

      expect(micPermission?.status).toBe(PermissionStatus.DENIED);
      expect(micPermission?.message).toBe('Microphone access denied');
      expect(micPermission?.guidance).toContain('Settings > Privacy > Microphone');
    });

    it('should handle microphone permission prompt', async () => {
      mockPermissionQuery.mockResolvedValue({ state: 'prompt' });

      const permissions = await permissionManager.checkPermissions();
      const micPermission = permissions.find(p => p.type === PermissionType.MICROPHONE);

      expect(micPermission?.status).toBe(PermissionStatus.PROMPT);
      expect(micPermission?.message).toBe('Microphone access required');
      expect(micPermission?.guidance).toContain('Click "Allow"');
    });

    it('should handle missing permissions API', async () => {
      // Mock missing permissions API
      const originalPermissions = mockNavigator.permissions;
      delete (mockNavigator as any).permissions;

      const permissions = await permissionManager.checkPermissions();
      const micPermission = permissions.find(p => p.type === PermissionType.MICROPHONE);

      expect(micPermission?.status).toBe(PermissionStatus.UNKNOWN);

      // Restore permissions API
      mockNavigator.permissions = originalPermissions;
    });

    it('should check display media permission availability', async () => {
      const permissions = await permissionManager.checkPermissions();
      const displayPermission = permissions.find(p => p.type === PermissionType.DISPLAY_MEDIA);

      expect(displayPermission?.status).toBe(PermissionStatus.PROMPT);
      expect(displayPermission?.message).toBe('Screen sharing access required');
    });

    it('should handle missing display media API', async () => {
      // Mock missing getDisplayMedia
      const originalGetDisplayMedia = mockNavigator.mediaDevices.getDisplayMedia;
      delete (mockNavigator.mediaDevices as any).getDisplayMedia;

      const permissions = await permissionManager.checkPermissions();
      const displayPermission = permissions.find(p => p.type === PermissionType.DISPLAY_MEDIA);

      expect(displayPermission?.status).toBe(PermissionStatus.DENIED);

      // Restore getDisplayMedia
      mockNavigator.mediaDevices.getDisplayMedia = originalGetDisplayMedia;
    });

    it('should check system audio capability', async () => {
      const permissions = await permissionManager.checkPermissions();
      const systemAudioPermission = permissions.find(p => p.type === PermissionType.SYSTEM_AUDIO);

      expect(systemAudioPermission?.status).toBe(PermissionStatus.PROMPT);
      expect(systemAudioPermission?.message).toBe('System audio capture needs to be enabled');
    });

    it('should handle insecure context for system audio', async () => {
      // Mock insecure context
      Object.defineProperty(window, 'isSecureContext', { value: false });

      const permissions = await permissionManager.checkPermissions();
      const systemAudioPermission = permissions.find(p => p.type === PermissionType.SYSTEM_AUDIO);

      expect(systemAudioPermission?.status).toBe(PermissionStatus.DENIED);

      // Restore secure context
      Object.defineProperty(window, 'isSecureContext', { value: true });
    });
  });

  describe('requestPermissions', () => {
    it('should request microphone and display media permissions successfully', async () => {
      const mockStream = {
        getTracks: vi.fn().mockReturnValue([
          { stop: vi.fn() }
        ])
      };

      mockGetUserMedia.mockResolvedValue(mockStream);
      mockGetDisplayMedia.mockResolvedValue(mockStream);

      const result = await permissionManager.requestPermissions();

      expect(result).toBe(true);
      expect(mockGetUserMedia).toHaveBeenCalledWith({ audio: true });
      expect(mockGetDisplayMedia).toHaveBeenCalledWith({ audio: true, video: false });
    });

    it('should fail if microphone permission is denied', async () => {
      mockGetUserMedia.mockRejectedValue(new Error('Permission denied'));

      const result = await permissionManager.requestPermissions();

      expect(result).toBe(false);
      expect(mockGetDisplayMedia).not.toHaveBeenCalled();
    });

    it('should fail if display media permission is denied', async () => {
      const mockStream = {
        getTracks: vi.fn().mockReturnValue([
          { stop: vi.fn() }
        ])
      };

      mockGetUserMedia.mockResolvedValue(mockStream);
      mockGetDisplayMedia.mockRejectedValue(new Error('Permission denied'));

      const result = await permissionManager.requestPermissions();

      expect(result).toBe(false);
    });

    it('should clean up streams after permission requests', async () => {
      const mockTrack = { stop: vi.fn() };
      const mockStream = {
        getTracks: vi.fn().mockReturnValue([mockTrack])
      };

      mockGetUserMedia.mockResolvedValue(mockStream);
      mockGetDisplayMedia.mockResolvedValue(mockStream);

      await permissionManager.requestPermissions();

      expect(mockTrack.stop).toHaveBeenCalledTimes(2); // Once for each stream
    });
  });

  describe('getPermissionStatus', () => {
    it('should return microphone permission status', async () => {
      mockPermissionQuery.mockResolvedValue({ state: 'granted' });

      const status = await permissionManager.getPermissionStatus(PermissionType.MICROPHONE);

      expect(status).toBe(PermissionStatus.GRANTED);
    });

    it('should return display media permission status', async () => {
      const status = await permissionManager.getPermissionStatus(PermissionType.DISPLAY_MEDIA);

      expect(status).toBe(PermissionStatus.PROMPT);
    });

    it('should return system audio permission status', async () => {
      const status = await permissionManager.getPermissionStatus(PermissionType.SYSTEM_AUDIO);

      expect(status).toBe(PermissionStatus.PROMPT);
    });
  });

  describe('getPermissionGuidance', () => {
    it('should provide Windows-specific microphone guidance', () => {
      const guidance = permissionManager.getPermissionGuidance(
        PermissionType.MICROPHONE, 
        PermissionStatus.DENIED
      );

      expect(guidance).toContain('Settings > Privacy > Microphone');
    });

    it('should provide macOS-specific microphone guidance', () => {
      // Mock macOS user agent
      Object.defineProperty(navigator, 'userAgent', {
        value: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)',
        configurable: true
      });

      const guidance = permissionManager.getPermissionGuidance(
        PermissionType.MICROPHONE, 
        PermissionStatus.DENIED
      );

      expect(guidance).toContain('System Preferences > Security & Privacy');
    });

    it('should provide display media guidance', () => {
      const guidance = permissionManager.getPermissionGuidance(
        PermissionType.DISPLAY_MEDIA, 
        PermissionStatus.PROMPT
      );

      expect(guidance).toContain('Share audio');
    });

    it('should provide system audio guidance', () => {
      const guidance = permissionManager.getPermissionGuidance(
        PermissionType.SYSTEM_AUDIO, 
        PermissionStatus.DENIED
      );

      expect(guidance).toContain('supported browser');
    });
  });

  describe('canRecord', () => {
    it('should return true when all permissions are granted', async () => {
      mockPermissionQuery.mockResolvedValue({ state: 'granted' });

      // Mock that display media and system audio are available
      vi.spyOn(permissionManager as any, 'checkDisplayMediaPermission')
        .mockResolvedValue(PermissionStatus.GRANTED);
      vi.spyOn(permissionManager as any, 'checkSystemAudioCapability')
        .mockResolvedValue(PermissionStatus.GRANTED);

      const canRecord = await permissionManager.canRecord();

      expect(canRecord).toBe(true);
    });

    it('should return false when microphone permission is denied', async () => {
      mockPermissionQuery.mockResolvedValue({ state: 'denied' });

      const canRecord = await permissionManager.canRecord();

      expect(canRecord).toBe(false);
    });

    it('should return false when display media is not available', async () => {
      mockPermissionQuery.mockResolvedValue({ state: 'granted' });

      // Mock missing getDisplayMedia
      delete (mockNavigator.mediaDevices as any).getDisplayMedia;

      const canRecord = await permissionManager.canRecord();

      expect(canRecord).toBe(false);
    });
  });

  describe('permission monitoring', () => {
    it('should notify when permissions change', async () => {
      const callback = vi.fn();
      permissionManager.onPermissionChange(callback);

      // Mock initial permission state
      mockPermissionQuery.mockResolvedValue({ state: 'prompt' });
      const initialPermissions = await permissionManager.checkPermissions();

      // Change permission state
      mockPermissionQuery.mockResolvedValue({ state: 'granted' });
      const changedPermissions = await permissionManager.checkPermissions();

      // Manually trigger the permission change notification to test the callback
      (permissionManager as any).notifyPermissionChange(changedPermissions);

      expect(callback).toHaveBeenCalledWith(changedPermissions);
    });

    it('should handle errors in permission monitoring', async () => {
      const consoleSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
      
      // Mock permission query to throw error
      mockPermissionQuery.mockRejectedValue(new Error('Permission query failed'));

      // Trigger permission monitoring
      await permissionManager.checkPermissions();

      expect(consoleSpy).toHaveBeenCalledWith(
        expect.stringContaining('Could not check microphone permission'),
        expect.any(Error)
      );

      consoleSpy.mockRestore();
    });
  });

  describe('factory function', () => {
    it('should create PermissionManager instance', () => {
      const manager = createPermissionManager();
      expect(manager).toBeInstanceOf(PermissionManagerImpl);
      manager.dispose();
    });
  });

  describe('cleanup', () => {
    it('should dispose resources properly', () => {
      const clearIntervalSpy = vi.spyOn(global, 'clearInterval');
      
      permissionManager.dispose();

      expect(clearIntervalSpy).toHaveBeenCalled();
    });
  });
});