// Unit tests for RecordingController service

import { describe, it, expect, beforeEach, afterEach, vi, Mock } from 'vitest';
import { RecordingControllerImpl, createRecordingController } from './RecordingController';
import { AudioCaptureManager } from './AudioCaptureManager';
import { RecordingState } from '../types/interfaces';

// Mock AudioCaptureManager
class MockAudioCaptureManager implements AudioCaptureManager {
  private isRecordingState = false;
  private currentDuration = 0;
  private stateChangeCallbacks: ((isRecording: boolean) => void)[] = [];

  async startRecording(): Promise<void> {
    if (this.isRecordingState) {
      throw new Error('Recording is already in progress');
    }
    this.isRecordingState = true;
    this.currentDuration = 0;
    this.notifyStateChange(true);
  }

  async stopRecording(): Promise<string> {
    if (!this.isRecordingState) {
      throw new Error('No recording in progress');
    }
    this.isRecordingState = false;
    const filePath = `recording-${Date.now()}.webm`;
    this.notifyStateChange(false);
    return filePath;
  }

  isRecording(): boolean {
    return this.isRecordingState;
  }

  getCurrentDuration(): number {
    return this.currentDuration;
  }

  onRecordingStateChange(callback: (isRecording: boolean) => void): void {
    this.stateChangeCallbacks.push(callback);
  }

  dispose(): void {
    this.isRecordingState = false;
    this.currentDuration = 0;
    this.stateChangeCallbacks = [];
  }

  // Test helper methods
  simulateDurationUpdate(duration: number): void {
    this.currentDuration = duration;
  }

  simulateStreamEnded(): void {
    if (this.isRecordingState) {
      this.isRecordingState = false;
      this.notifyStateChange(false);
    }
  }

  simulateError(): void {
    this.isRecordingState = false;
    this.notifyStateChange(false);
  }

  private notifyStateChange(isRecording: boolean): void {
    this.stateChangeCallbacks.forEach(callback => {
      try {
        callback(isRecording);
      } catch (error) {
        console.error('Error in mock state change callback:', error);
      }
    });
  }
}

describe('RecordingController', () => {
  let mockAudioManager: MockAudioCaptureManager;
  let recordingController: RecordingControllerImpl;

  beforeEach(() => {
    mockAudioManager = new MockAudioCaptureManager();
    recordingController = new RecordingControllerImpl(mockAudioManager);
  });

  afterEach(() => {
    recordingController.dispose();
  });

  describe('Factory function', () => {
    it('should create a RecordingController instance', () => {
      const controller = createRecordingController();
      expect(controller).toBeDefined();
      expect(typeof controller.startRecording).toBe('function');
      expect(typeof controller.stopRecording).toBe('function');
      expect(typeof controller.isRecording).toBe('function');
      expect(typeof controller.getCurrentDuration).toBe('function');
      expect(typeof controller.getRecordingState).toBe('function');
    });

    it('should create a RecordingController with custom audio manager', () => {
      const customAudioManager = new MockAudioCaptureManager();
      const controller = createRecordingController(customAudioManager);
      expect(controller).toBeDefined();
    });
  });

  describe('Initial state', () => {
    it('should start in IDLE state', () => {
      expect(recordingController.getRecordingState()).toBe(RecordingState.IDLE);
      expect(recordingController.isRecording()).toBe(false);
      expect(recordingController.getCurrentDuration()).toBe(0);
    });

    it('should allow starting recording from IDLE state', () => {
      expect(recordingController.canStartRecording()).toBe(true);
      expect(recordingController.canStopRecording()).toBe(false);
      expect(recordingController.isInErrorState()).toBe(false);
    });
  });

  describe('startRecording', () => {
    it('should start recording successfully', async () => {
      const stateChangeSpy = vi.fn();
      recordingController.onStateChange(stateChangeSpy);

      await recordingController.startRecording();

      expect(recordingController.getRecordingState()).toBe(RecordingState.RECORDING);
      expect(recordingController.isRecording()).toBe(true);
      expect(recordingController.canStartRecording()).toBe(false);
      expect(recordingController.canStopRecording()).toBe(true);
      expect(stateChangeSpy).toHaveBeenCalledWith(RecordingState.RECORDING, 0);
    });

    it('should throw error if already recording', async () => {
      await recordingController.startRecording();
      
      await expect(recordingController.startRecording()).rejects.toThrow('Recording is already in progress');
      expect(recordingController.getRecordingState()).toBe(RecordingState.RECORDING);
    });

    it('should throw error if in STOPPING state', async () => {
      await recordingController.startRecording();
      
      // Start stopping process but don't await it
      const stopPromise = recordingController.stopRecording();
      
      // Try to start while stopping
      await expect(recordingController.startRecording()).rejects.toThrow('Cannot start recording while stopping current recording');
      
      // Complete the stop
      await stopPromise;
    });

    it('should handle audio manager start failure', async () => {
      const stateChangeSpy = vi.fn();
      recordingController.onStateChange(stateChangeSpy);

      // Mock audio manager to throw error
      vi.spyOn(mockAudioManager, 'startRecording').mockRejectedValue(new Error('Audio device not available'));

      await expect(recordingController.startRecording()).rejects.toThrow('Audio device not available');
      expect(recordingController.getRecordingState()).toBe(RecordingState.ERROR);
      expect(stateChangeSpy).toHaveBeenCalledWith(RecordingState.ERROR, 0);
    });
  });

  describe('stopRecording', () => {
    it('should stop recording successfully', async () => {
      const stateChangeSpy = vi.fn();
      recordingController.onStateChange(stateChangeSpy);

      await recordingController.startRecording();
      expect(recordingController.isRecording()).toBe(true);

      const filePath = await recordingController.stopRecording();

      expect(recordingController.getRecordingState()).toBe(RecordingState.IDLE);
      expect(recordingController.isRecording()).toBe(false);
      expect(filePath).toMatch(/^recording-.*\.webm$/);
      expect(recordingController.getCurrentDuration()).toBe(0);
      expect(stateChangeSpy).toHaveBeenCalledWith(RecordingState.STOPPING, 0);
      expect(stateChangeSpy).toHaveBeenCalledWith(RecordingState.IDLE, 0);
    });

    it('should throw error if not recording', async () => {
      await expect(recordingController.stopRecording()).rejects.toThrow('No recording in progress');
      expect(recordingController.getRecordingState()).toBe(RecordingState.IDLE);
    });

    it('should handle audio manager stop failure', async () => {
      const stateChangeSpy = vi.fn();
      recordingController.onStateChange(stateChangeSpy);

      await recordingController.startRecording();

      // Mock audio manager to throw error
      vi.spyOn(mockAudioManager, 'stopRecording').mockRejectedValue(new Error('Failed to save recording'));

      await expect(recordingController.stopRecording()).rejects.toThrow('Failed to save recording');
      expect(recordingController.getRecordingState()).toBe(RecordingState.ERROR);
      expect(stateChangeSpy).toHaveBeenCalledWith(RecordingState.ERROR, 0);
    });
  });

  describe('Duration tracking', () => {
    it('should track duration during recording', async () => {
      const durationSpy = vi.fn();
      recordingController.onDurationUpdate(durationSpy);

      await recordingController.startRecording();

      // Simulate duration updates
      mockAudioManager.simulateDurationUpdate(5);
      
      // Wait for interval to trigger
      await new Promise(resolve => setTimeout(resolve, 1100));

      expect(durationSpy).toHaveBeenCalledWith(5);
      expect(recordingController.getCurrentDuration()).toBe(5);
    });

    it('should stop tracking duration when recording stops', async () => {
      const durationSpy = vi.fn();
      recordingController.onDurationUpdate(durationSpy);

      await recordingController.startRecording();
      mockAudioManager.simulateDurationUpdate(10);
      
      await new Promise(resolve => setTimeout(resolve, 1100));
      expect(durationSpy).toHaveBeenCalledWith(10);

      await recordingController.stopRecording();
      
      // Duration should reset to 0 after stopping
      expect(recordingController.getCurrentDuration()).toBe(0);
      
      // Clear the spy and wait to ensure no more calls
      durationSpy.mockClear();
      await new Promise(resolve => setTimeout(resolve, 1100));
      expect(durationSpy).not.toHaveBeenCalled();
    });

    it('should not notify duration updates if duration has not changed', async () => {
      const durationSpy = vi.fn();
      recordingController.onDurationUpdate(durationSpy);

      await recordingController.startRecording();
      mockAudioManager.simulateDurationUpdate(5);
      
      await new Promise(resolve => setTimeout(resolve, 1100));
      expect(durationSpy).toHaveBeenCalledTimes(1);

      // Keep same duration
      mockAudioManager.simulateDurationUpdate(5);
      durationSpy.mockClear();
      
      await new Promise(resolve => setTimeout(resolve, 1100));
      expect(durationSpy).not.toHaveBeenCalled();
    });
  });

  describe('State change callbacks', () => {
    it('should notify multiple state change callbacks', async () => {
      const callback1 = vi.fn();
      const callback2 = vi.fn();

      recordingController.onStateChange(callback1);
      recordingController.onStateChange(callback2);

      await recordingController.startRecording();

      expect(callback1).toHaveBeenCalledWith(RecordingState.RECORDING, 0);
      expect(callback2).toHaveBeenCalledWith(RecordingState.RECORDING, 0);
    });

    it('should handle callback errors gracefully', async () => {
      const errorCallback = vi.fn().mockImplementation(() => {
        throw new Error('Callback error');
      });
      const normalCallback = vi.fn();

      recordingController.onStateChange(errorCallback);
      recordingController.onStateChange(normalCallback);

      const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

      await recordingController.startRecording();

      expect(errorCallback).toHaveBeenCalled();
      expect(normalCallback).toHaveBeenCalledWith(RecordingState.RECORDING, 0);
      expect(consoleSpy).toHaveBeenCalledWith('Error in recording state change callback:', expect.any(Error));

      consoleSpy.mockRestore();
    });
  });

  describe('Audio manager integration', () => {
    it('should handle unexpected audio manager state changes', async () => {
      const stateChangeSpy = vi.fn();
      recordingController.onStateChange(stateChangeSpy);

      await recordingController.startRecording();
      expect(recordingController.getRecordingState()).toBe(RecordingState.RECORDING);

      // Simulate audio manager stopping unexpectedly (e.g., stream ended)
      mockAudioManager.simulateStreamEnded();

      // Wait for callback processing
      await new Promise(resolve => setTimeout(resolve, 50));

      expect(recordingController.getRecordingState()).toBe(RecordingState.ERROR);
      expect(stateChangeSpy).toHaveBeenCalledWith(RecordingState.ERROR, 0);
    });
  });

  describe('State validation methods', () => {
    it('should correctly report state validation', async () => {
      // IDLE state
      expect(recordingController.canStartRecording()).toBe(true);
      expect(recordingController.canStopRecording()).toBe(false);
      expect(recordingController.isInErrorState()).toBe(false);

      // RECORDING state
      await recordingController.startRecording();
      expect(recordingController.canStartRecording()).toBe(false);
      expect(recordingController.canStopRecording()).toBe(true);
      expect(recordingController.isInErrorState()).toBe(false);

      await recordingController.stopRecording();

      // Back to IDLE
      expect(recordingController.canStartRecording()).toBe(true);
      expect(recordingController.canStopRecording()).toBe(false);
      expect(recordingController.isInErrorState()).toBe(false);
    });

    it('should handle ERROR state correctly', async () => {
      // Force error state
      vi.spyOn(mockAudioManager, 'startRecording').mockRejectedValue(new Error('Test error'));
      
      await expect(recordingController.startRecording()).rejects.toThrow('Test error');
      
      expect(recordingController.canStartRecording()).toBe(true); // Can start from error
      expect(recordingController.canStopRecording()).toBe(false);
      expect(recordingController.isInErrorState()).toBe(true);
    });
  });

  describe('Error recovery', () => {
    it('should allow resetting from error state', async () => {
      const stateChangeSpy = vi.fn();
      recordingController.onStateChange(stateChangeSpy);

      // Force error state
      vi.spyOn(mockAudioManager, 'startRecording').mockRejectedValue(new Error('Test error'));
      await expect(recordingController.startRecording()).rejects.toThrow('Test error');
      
      expect(recordingController.getRecordingState()).toBe(RecordingState.ERROR);
      expect(recordingController.isInErrorState()).toBe(true);

      // Reset from error
      recordingController.resetFromError();

      expect(recordingController.getRecordingState()).toBe(RecordingState.IDLE);
      expect(recordingController.isInErrorState()).toBe(false);
      expect(recordingController.getCurrentDuration()).toBe(0);
      expect(stateChangeSpy).toHaveBeenCalledWith(RecordingState.IDLE, 0);
    });

    it('should not reset if not in error state', () => {
      const stateChangeSpy = vi.fn();
      recordingController.onStateChange(stateChangeSpy);

      expect(recordingController.getRecordingState()).toBe(RecordingState.IDLE);
      
      recordingController.resetFromError();
      
      expect(recordingController.getRecordingState()).toBe(RecordingState.IDLE);
      expect(stateChangeSpy).not.toHaveBeenCalled();
    });
  });

  describe('dispose', () => {
    it('should clean up resources when disposed', async () => {
      const stateChangeSpy = vi.fn();
      const durationSpy = vi.fn();
      
      recordingController.onStateChange(stateChangeSpy);
      recordingController.onDurationUpdate(durationSpy);

      await recordingController.startRecording();
      
      recordingController.dispose();

      // Callbacks should be cleared
      stateChangeSpy.mockClear();
      durationSpy.mockClear();

      // Simulate duration update - should not trigger callbacks
      mockAudioManager.simulateDurationUpdate(10);
      await new Promise(resolve => setTimeout(resolve, 1100));

      expect(stateChangeSpy).not.toHaveBeenCalled();
      expect(durationSpy).not.toHaveBeenCalled();
    });

    it('should handle dispose when not recording', () => {
      expect(() => recordingController.dispose()).not.toThrow();
    });
  });

  describe('Duration update callbacks', () => {
    it('should notify multiple duration update callbacks', async () => {
      const callback1 = vi.fn();
      const callback2 = vi.fn();

      recordingController.onDurationUpdate(callback1);
      recordingController.onDurationUpdate(callback2);

      await recordingController.startRecording();
      mockAudioManager.simulateDurationUpdate(3);

      await new Promise(resolve => setTimeout(resolve, 1100));

      expect(callback1).toHaveBeenCalledWith(3);
      expect(callback2).toHaveBeenCalledWith(3);
    });

    it('should handle duration callback errors gracefully', async () => {
      const errorCallback = vi.fn().mockImplementation(() => {
        throw new Error('Duration callback error');
      });
      const normalCallback = vi.fn();

      recordingController.onDurationUpdate(errorCallback);
      recordingController.onDurationUpdate(normalCallback);

      const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

      await recordingController.startRecording();
      mockAudioManager.simulateDurationUpdate(5);

      await new Promise(resolve => setTimeout(resolve, 1100));

      expect(errorCallback).toHaveBeenCalled();
      expect(normalCallback).toHaveBeenCalledWith(5);
      expect(consoleSpy).toHaveBeenCalledWith('Error in duration update callback:', expect.any(Error));

      consoleSpy.mockRestore();
    });
  });
});