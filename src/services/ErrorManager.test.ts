// Tests for ErrorManager service
// Tests error handling, user-friendly messages, recovery mechanisms, and logging

import { describe, it, expect, beforeEach, afterEach, vi, Mock } from 'vitest';
import { 
  ErrorManagerImpl, 
  ErrorSeverity, 
  ErrorCategory,
  createErrorManager 
} from './ErrorManager';
import { ErrorCode } from '../types/interfaces';

// Mock navigator APIs
const mockNavigator = {
  mediaDevices: {
    getUserMedia: vi.fn(),
    enumerateDevices: vi.fn()
  },
  userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36'
};

// Mock global navigator
Object.defineProperty(global, 'navigator', {
  writable: true,
  value: mockNavigator
});

describe('ErrorManager', () => {
  let errorManager: ErrorManagerImpl;
  let mockGetUserMedia: Mock;
  let mockEnumerateDevices: Mock;

  beforeEach(() => {
    vi.clearAllMocks();
    
    mockGetUserMedia = mockNavigator.mediaDevices.getUserMedia as Mock;
    mockEnumerateDevices = mockNavigator.mediaDevices.enumerateDevices as Mock;
    
    errorManager = new ErrorManagerImpl();
  });

  afterEach(() => {
    errorManager.dispose();
  });

  describe('handleError', () => {
    it('should create error details for permission denied error', () => {
      const error = new Error('Permission denied');
      const context = { action: 'startRecording' };

      const errorDetails = errorManager.handleError(error, context);

      expect(errorDetails.code).toBe('PERMISSION_DENIED');
      expect(errorDetails.category).toBe(ErrorCategory.PERMISSION);
      expect(errorDetails.severity).toBe(ErrorSeverity.HIGH);
      expect(errorDetails.message).toBe('Permission denied');
      expect(errorDetails.userMessage).toContain('Permission required');
      expect(errorDetails.context).toBe(context);
      expect(errorDetails.timestamp).toBeInstanceOf(Date);
    });

    it('should create error details for device not available error', () => {
      const error = new Error('Audio device not found');

      const errorDetails = errorManager.handleError(error);

      expect(errorDetails.code).toBe('DEVICE_NOT_AVAILABLE');
      expect(errorDetails.category).toBe(ErrorCategory.DEVICE);
      expect(errorDetails.severity).toBe(ErrorSeverity.HIGH);
      expect(errorDetails.userMessage).toContain('Audio device unavailable');
    });

    it('should create error details for recording failed error', () => {
      const error = new Error('Recording capture failed');

      const errorDetails = errorManager.handleError(error);

      expect(errorDetails.code).toBe('RECORDING_FAILED');
      expect(errorDetails.category).toBe(ErrorCategory.RECORDING);
      expect(errorDetails.severity).toBe(ErrorSeverity.MEDIUM);
      expect(errorDetails.userMessage).toContain('Recording failed');
    });

    it('should create error details for transcription failed error', () => {
      const error = new Error('Whisper model failed to load');

      const errorDetails = errorManager.handleError(error);

      expect(errorDetails.code).toBe('TRANSCRIPTION_FAILED');
      expect(errorDetails.category).toBe(ErrorCategory.TRANSCRIPTION);
      expect(errorDetails.severity).toBe(ErrorSeverity.MEDIUM);
      expect(errorDetails.userMessage).toContain('Transcription failed');
    });

    it('should create error details for file operation failed error', () => {
      const error = new Error('File write failed - disk full');

      const errorDetails = errorManager.handleError(error);

      expect(errorDetails.code).toBe('FILE_OPERATION_FAILED');
      expect(errorDetails.category).toBe(ErrorCategory.FILE_SYSTEM);
      expect(errorDetails.severity).toBe(ErrorSeverity.MEDIUM);
      expect(errorDetails.userMessage).toContain('File operation failed');
    });

    it('should create error details for unknown error', () => {
      const error = new Error('Something unexpected happened');

      const errorDetails = errorManager.handleError(error);

      expect(errorDetails.code).toBe('UNKNOWN_ERROR');
      expect(errorDetails.category).toBe(ErrorCategory.SYSTEM);
      expect(errorDetails.severity).toBe(ErrorSeverity.LOW);
      expect(errorDetails.userMessage).toContain('An unexpected error occurred');
    });

    it('should add error to history', () => {
      const error = new Error('Test error');

      errorManager.handleError(error);

      const history = errorManager.getErrorHistory();
      expect(history).toHaveLength(1);
      expect(history[0].message).toBe('Test error');
    });

    it('should notify error callbacks', () => {
      const callback = vi.fn();
      errorManager.onError(callback);

      const error = new Error('Test error');
      const errorDetails = errorManager.handleError(error);

      expect(callback).toHaveBeenCalledWith(errorDetails);
    });
  });

  describe('getUserFriendlyMessage', () => {
    it('should return user-friendly message for permission error', () => {
      const error = new Error('Permission denied');

      const message = errorManager.getUserFriendlyMessage(error);

      expect(message).toContain('Permission required');
    });

    it('should return user-friendly message for device error', () => {
      const error = new Error('Audio device not available');

      const message = errorManager.getUserFriendlyMessage(error);

      expect(message).toContain('Audio device unavailable');
    });

    it('should return user-friendly message for unknown error', () => {
      const error = new Error('Random error message');

      const message = errorManager.getUserFriendlyMessage(error);

      expect(message).toContain('An unexpected error occurred');
    });
  });

  describe('getRecoveryGuidance', () => {
    it('should provide recovery guidance for permission denied', () => {
      const guidance = errorManager.getRecoveryGuidance('PERMISSION_DENIED');

      expect(guidance).toContain('Check browser permissions for microphone and screen sharing');
      expect(guidance).toContain('Refresh the page and allow permissions when prompted');
      expect(guidance.length).toBeGreaterThan(0);
    });

    it('should provide recovery guidance for device not available', () => {
      const guidance = errorManager.getRecoveryGuidance('DEVICE_NOT_AVAILABLE');

      expect(guidance).toContain('Check that your audio devices are connected and working');
      expect(guidance).toContain('Try restarting the application');
      expect(guidance.length).toBeGreaterThan(0);
    });

    it('should provide recovery guidance for recording failed', () => {
      const guidance = errorManager.getRecoveryGuidance('RECORDING_FAILED');

      expect(guidance).toContain('Stop any other recording applications');
      expect(guidance).toContain('Check available disk space');
      expect(guidance.length).toBeGreaterThan(0);
    });

    it('should provide recovery guidance for transcription failed', () => {
      const guidance = errorManager.getRecoveryGuidance('TRANSCRIPTION_FAILED');

      expect(guidance).toContain('Check that the audio file is not corrupted');
      expect(guidance).toContain('Try transcribing a shorter audio segment');
      expect(guidance.length).toBeGreaterThan(0);
    });

    it('should provide recovery guidance for file operation failed', () => {
      const guidance = errorManager.getRecoveryGuidance('FILE_OPERATION_FAILED');

      expect(guidance).toContain('Check available disk space');
      expect(guidance).toContain('Verify write permissions to the storage location');
      expect(guidance.length).toBeGreaterThan(0);
    });

    it('should provide default recovery guidance for unknown error', () => {
      const guidance = errorManager.getRecoveryGuidance('UNKNOWN_ERROR');

      expect(guidance).toContain('Try refreshing the application');
      expect(guidance).toContain('Restart the application');
      expect(guidance.length).toBeGreaterThan(0);
    });
  });

  describe('attemptRecovery', () => {
    it('should attempt recovery for permission denied error', async () => {
      const mockStream = {
        getTracks: vi.fn().mockReturnValue([
          { stop: vi.fn() }
        ])
      };
      mockGetUserMedia.mockResolvedValue(mockStream);

      const errorDetails = {
        code: 'PERMISSION_DENIED' as ErrorCode,
        category: ErrorCategory.PERMISSION,
        severity: ErrorSeverity.HIGH,
        message: 'Permission denied',
        userMessage: 'Permission required',
        guidance: 'Allow permissions',
        recoveryActions: [],
        timestamp: new Date()
      };

      const result = await errorManager.attemptRecovery(errorDetails);

      expect(result.success).toBe(true);
      expect(result.actionsTaken).toContain('Requested permissions again');
      expect(mockGetUserMedia).toHaveBeenCalledWith({ audio: true });
    });

    it('should fail recovery for permission denied when getUserMedia fails', async () => {
      mockGetUserMedia.mockRejectedValue(new Error('Permission denied'));

      const errorDetails = {
        code: 'PERMISSION_DENIED' as ErrorCode,
        category: ErrorCategory.PERMISSION,
        severity: ErrorSeverity.HIGH,
        message: 'Permission denied',
        userMessage: 'Permission required',
        guidance: 'Allow permissions',
        recoveryActions: [],
        timestamp: new Date()
      };

      const result = await errorManager.attemptRecovery(errorDetails);

      expect(result.success).toBe(false);
    });

    it('should attempt recovery for device not available error', async () => {
      const mockDevices = [
        { kind: 'audioinput', deviceId: 'device1', label: 'Microphone' }
      ];
      mockEnumerateDevices.mockResolvedValue(mockDevices);

      const errorDetails = {
        code: 'DEVICE_NOT_AVAILABLE' as ErrorCode,
        category: ErrorCategory.DEVICE,
        severity: ErrorSeverity.HIGH,
        message: 'Device not available',
        userMessage: 'Audio device unavailable',
        guidance: 'Check devices',
        recoveryActions: [],
        timestamp: new Date()
      };

      const result = await errorManager.attemptRecovery(errorDetails);

      expect(result.success).toBe(true);
      expect(result.actionsTaken).toContain('Refreshed audio device list');
      expect(mockEnumerateDevices).toHaveBeenCalled();
    });

    it('should handle recovery for other error types', async () => {
      const errorDetails = {
        code: 'RECORDING_FAILED' as ErrorCode,
        category: ErrorCategory.RECORDING,
        severity: ErrorSeverity.MEDIUM,
        message: 'Recording failed',
        userMessage: 'Recording failed',
        guidance: 'Try again',
        recoveryActions: [],
        timestamp: new Date()
      };

      const result = await errorManager.attemptRecovery(errorDetails);

      expect(result.success).toBe(true);
      expect(result.actionsTaken).toContain('Reset recording state');
    });

    it('should handle recovery errors gracefully', async () => {
      mockGetUserMedia.mockImplementation(() => {
        throw new Error('Recovery failed');
      });

      const errorDetails = {
        code: 'PERMISSION_DENIED' as ErrorCode,
        category: ErrorCategory.PERMISSION,
        severity: ErrorSeverity.HIGH,
        message: 'Permission denied',
        userMessage: 'Permission required',
        guidance: 'Allow permissions',
        recoveryActions: [],
        timestamp: new Date()
      };

      const result = await errorManager.attemptRecovery(errorDetails);

      expect(result.success).toBe(false);
      expect(result.message).toContain('Recovery failed');
    });
  });

  describe('logError', () => {
    it('should log high severity errors as error level', () => {
      const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

      const errorDetails = {
        code: 'PERMISSION_DENIED' as ErrorCode,
        category: ErrorCategory.PERMISSION,
        severity: ErrorSeverity.HIGH,
        message: 'Permission denied',
        userMessage: 'Permission required',
        guidance: 'Allow permissions',
        recoveryActions: [],
        timestamp: new Date()
      };

      errorManager.logError(errorDetails);

      expect(consoleSpy).toHaveBeenCalledWith(
        expect.stringContaining('[PERMISSION] PERMISSION_DENIED'),
        errorDetails
      );

      consoleSpy.mockRestore();
    });

    it('should log medium severity errors as warning level', () => {
      const consoleSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});

      const errorDetails = {
        code: 'RECORDING_FAILED' as ErrorCode,
        category: ErrorCategory.RECORDING,
        severity: ErrorSeverity.MEDIUM,
        message: 'Recording failed',
        userMessage: 'Recording failed',
        guidance: 'Try again',
        recoveryActions: [],
        timestamp: new Date()
      };

      errorManager.logError(errorDetails);

      expect(consoleSpy).toHaveBeenCalledWith(
        expect.stringContaining('[RECORDING] RECORDING_FAILED'),
        errorDetails
      );

      consoleSpy.mockRestore();
    });

    it('should log low severity errors as info level', () => {
      const consoleSpy = vi.spyOn(console, 'info').mockImplementation(() => {});

      const errorDetails = {
        code: 'UNKNOWN_ERROR' as ErrorCode,
        category: ErrorCategory.SYSTEM,
        severity: ErrorSeverity.LOW,
        message: 'Unknown error',
        userMessage: 'An error occurred',
        guidance: 'Try again',
        recoveryActions: [],
        timestamp: new Date()
      };

      errorManager.logError(errorDetails);

      expect(consoleSpy).toHaveBeenCalledWith(
        expect.stringContaining('[SYSTEM] UNKNOWN_ERROR'),
        errorDetails
      );

      consoleSpy.mockRestore();
    });
  });

  describe('error history', () => {
    it('should maintain error history', () => {
      const error1 = new Error('First error');
      const error2 = new Error('Second error');

      errorManager.handleError(error1);
      errorManager.handleError(error2);

      const history = errorManager.getErrorHistory();
      expect(history).toHaveLength(2);
      expect(history[0].message).toBe('Second error'); // Most recent first
      expect(history[1].message).toBe('First error');
    });

    it('should limit error history size', () => {
      // Create more errors than the max history size (100)
      for (let i = 0; i < 105; i++) {
        const error = new Error(`Error ${i}`);
        errorManager.handleError(error);
      }

      const history = errorManager.getErrorHistory();
      expect(history.length).toBeLessThanOrEqual(100);
      expect(history[0].message).toBe('Error 104'); // Most recent
    });

    it('should clear error history', () => {
      const error = new Error('Test error');
      errorManager.handleError(error);

      expect(errorManager.getErrorHistory()).toHaveLength(1);

      errorManager.clearErrorHistory();

      expect(errorManager.getErrorHistory()).toHaveLength(0);
    });
  });

  describe('error callbacks', () => {
    it('should handle errors in error callbacks gracefully', () => {
      const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
      
      const faultyCallback = vi.fn().mockImplementation(() => {
        throw new Error('Callback error');
      });
      
      errorManager.onError(faultyCallback);

      const error = new Error('Test error');
      errorManager.handleError(error);

      expect(faultyCallback).toHaveBeenCalled();
      expect(consoleSpy).toHaveBeenCalledWith(
        'Error in error callback:',
        expect.any(Error)
      );

      consoleSpy.mockRestore();
    });
  });

  describe('factory function', () => {
    it('should create ErrorManager instance', () => {
      const manager = createErrorManager();
      expect(manager).toBeInstanceOf(ErrorManagerImpl);
      manager.dispose();
    });
  });

  describe('cleanup', () => {
    it('should dispose resources properly', () => {
      const callback = vi.fn();
      errorManager.onError(callback);
      errorManager.handleError(new Error('Test'));

      expect(errorManager.getErrorHistory()).toHaveLength(1);

      errorManager.dispose();

      // After disposal, callbacks and history should be cleared
      expect(errorManager.getErrorHistory()).toHaveLength(0);
    });
  });
});