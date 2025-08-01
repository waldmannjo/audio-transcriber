// Unit tests for AudioCaptureManager service

import { describe, it, expect, beforeEach, afterEach, vi, Mock } from 'vitest';
import { AudioCaptureManagerImpl, createAudioCaptureManager } from './AudioCaptureManager';
import { RecordingState } from '../types/interfaces';

// Mock BlobEvent since it's not available in Node.js test environment
class MockBlobEvent extends Event {
  data: Blob;
  
  constructor(type: string, eventInitDict: { data: Blob }) {
    super(type);
    this.data = eventInitDict.data;
  }
}

// Make BlobEvent available globally
global.BlobEvent = MockBlobEvent as any;

// Mock MediaRecorder
class MockMediaRecorder {
  state: 'inactive' | 'recording' | 'paused' = 'inactive';
  private eventListeners: { [key: string]: EventListener[] } = {};

  constructor(public stream: MediaStream, public options?: MediaRecorderOptions) {}

  start(timeslice?: number): void {
    this.state = 'recording';
    // Simulate data available events
    setTimeout(() => {
      this.dispatchEvent(new MockBlobEvent('dataavailable', { 
        data: new Blob(['mock audio data'], { type: 'audio/webm' })
      }));
    }, 100);
  }

  stop(): void {
    this.state = 'inactive';
    setTimeout(() => {
      this.dispatchEvent(new Event('stop'));
    }, 50);
  }

  addEventListener(type: string, listener: EventListener): void {
    if (!this.eventListeners[type]) {
      this.eventListeners[type] = [];
    }
    this.eventListeners[type].push(listener);
  }

  removeEventListener(type: string, listener: EventListener): void {
    if (this.eventListeners[type]) {
      const index = this.eventListeners[type].indexOf(listener);
      if (index > -1) {
        this.eventListeners[type].splice(index, 1);
      }
    }
  }

  dispatchEvent(event: Event): boolean {
    const listeners = this.eventListeners[event.type] || [];
    listeners.forEach(listener => listener(event));
    return true;
  }

  static isTypeSupported(mimeType: string): boolean {
    return mimeType === 'audio/webm;codecs=opus' || mimeType === 'audio/webm';
  }
}

// Mock MediaStreamTrack
class MockMediaStreamTrack {
  kind: 'audio' | 'video' = 'audio';
  enabled = true;
  readyState: 'live' | 'ended' = 'live';
  private eventListeners: { [key: string]: EventListener[] } = {};

  stop(): void {
    this.readyState = 'ended';
    this.dispatchEvent(new Event('ended'));
  }

  addEventListener(type: string, listener: EventListener): void {
    if (!this.eventListeners[type]) {
      this.eventListeners[type] = [];
    }
    this.eventListeners[type].push(listener);
  }

  removeEventListener(type: string, listener: EventListener): void {
    if (this.eventListeners[type]) {
      const index = this.eventListeners[type].indexOf(listener);
      if (index > -1) {
        this.eventListeners[type].splice(index, 1);
      }
    }
  }

  dispatchEvent(event: Event): boolean {
    const listeners = this.eventListeners[event.type] || [];
    listeners.forEach(listener => listener(event));
    return true;
  }
}

// Mock MediaStream
class MockMediaStream {
  private audioTracks: MockMediaStreamTrack[] = [new MockMediaStreamTrack()];

  getAudioTracks(): MockMediaStreamTrack[] {
    return this.audioTracks;
  }

  getTracks(): MockMediaStreamTrack[] {
    return this.audioTracks;
  }
}

// Mock FileReader
class MockFileReader {
  result: string | ArrayBuffer | null = null;
  onload: ((event: ProgressEvent<FileReader>) => void) | null = null;
  onerror: ((event: ProgressEvent<FileReader>) => void) | null = null;

  readAsDataURL(blob: Blob): void {
    setTimeout(() => {
      this.result = 'data:audio/webm;base64,mockbase64data';
      if (this.onload) {
        this.onload({} as ProgressEvent<FileReader>);
      }
    }, 50);
  }
}

// Setup global mocks
beforeEach(() => {
  // Mock MediaRecorder
  global.MediaRecorder = MockMediaRecorder as any;
  
  // Mock FileReader
  global.FileReader = MockFileReader as any;

  // Mock navigator.mediaDevices.getDisplayMedia
  global.navigator = {
    mediaDevices: {
      getDisplayMedia: vi.fn().mockResolvedValue(new MockMediaStream())
    }
  } as any;

  // Mock Date.now for consistent timing
  vi.spyOn(Date, 'now').mockReturnValue(1000000);
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('AudioCaptureManager', () => {
  let audioManager: AudioCaptureManagerImpl;

  beforeEach(() => {
    audioManager = new AudioCaptureManagerImpl();
  });

  afterEach(() => {
    audioManager.dispose();
  });

  describe('Factory function', () => {
    it('should create an AudioCaptureManager instance', () => {
      const manager = createAudioCaptureManager();
      expect(manager).toBeDefined();
      expect(typeof manager.startRecording).toBe('function');
      expect(typeof manager.stopRecording).toBe('function');
      expect(typeof manager.isRecording).toBe('function');
      expect(typeof manager.getCurrentDuration).toBe('function');
    });
  });

  describe('Initial state', () => {
    it('should not be recording initially', () => {
      expect(audioManager.isRecording()).toBe(false);
    });

    it('should have zero duration initially', () => {
      expect(audioManager.getCurrentDuration()).toBe(0);
    });
  });

  describe('startRecording', () => {
    it('should start recording successfully', async () => {
      const stateChangeSpy = vi.fn();
      audioManager.onRecordingStateChange(stateChangeSpy);

      await audioManager.startRecording();

      expect(audioManager.isRecording()).toBe(true);
      expect(stateChangeSpy).toHaveBeenCalledWith(true);
      expect(navigator.mediaDevices.getDisplayMedia).toHaveBeenCalledWith({
        video: false,
        audio: {
          echoCancellation: false,
          noiseSuppression: false,
          autoGainControl: false,
          sampleRate: 44100,
          channelCount: 2
        }
      });
    });

    it('should throw error if already recording', async () => {
      await audioManager.startRecording();
      
      await expect(audioManager.startRecording()).rejects.toThrow('Recording is already in progress');
    });

    it('should handle getDisplayMedia failure', async () => {
      const error = new Error('Permission denied');
      (navigator.mediaDevices.getDisplayMedia as Mock).mockRejectedValue(error);

      await expect(audioManager.startRecording()).rejects.toThrow('Failed to start recording: Permission denied');
      expect(audioManager.isRecording()).toBe(false);
    });

    it('should handle stream with no audio tracks', async () => {
      const mockStream = new MockMediaStream();
      mockStream.getAudioTracks = vi.fn().mockReturnValue([]);
      (navigator.mediaDevices.getDisplayMedia as Mock).mockResolvedValue(mockStream);

      await expect(audioManager.startRecording()).rejects.toThrow('No audio track available in the captured stream');
    });
  });

  describe('stopRecording', () => {
    it('should stop recording and return file path', async () => {
      const stateChangeSpy = vi.fn();
      audioManager.onRecordingStateChange(stateChangeSpy);

      await audioManager.startRecording();
      expect(audioManager.isRecording()).toBe(true);

      // Wait for mock data to be recorded
      await new Promise(resolve => setTimeout(resolve, 150));

      const filePath = await audioManager.stopRecording();

      expect(audioManager.isRecording()).toBe(false);
      expect(filePath).toMatch(/^recording-.*\.webm$/);
      expect(stateChangeSpy).toHaveBeenCalledWith(false);
    });

    it('should throw error if not recording', async () => {
      await expect(audioManager.stopRecording()).rejects.toThrow('No recording in progress');
    });

    it('should handle case with no recorded data', async () => {
      // Mock MediaRecorder to not produce any data
      class EmptyMockMediaRecorder extends MockMediaRecorder {
        start(): void {
          this.state = 'recording';
          // Don't dispatch dataavailable event
        }
        
        static isTypeSupported(mimeType: string): boolean {
          return mimeType === 'audio/webm;codecs=opus' || mimeType === 'audio/webm';
        }
      }
      
      global.MediaRecorder = EmptyMockMediaRecorder as any;

      await audioManager.startRecording();
      await expect(audioManager.stopRecording()).rejects.toThrow('No audio data recorded');
    });
  });

  describe('getCurrentDuration', () => {
    it('should return 0 when not recording', () => {
      expect(audioManager.getCurrentDuration()).toBe(0);
    });

    it('should return correct duration when recording', async () => {
      // Mock Date.now to simulate time passage
      let currentTime = 1000000;
      vi.spyOn(Date, 'now').mockImplementation(() => currentTime);

      await audioManager.startRecording();
      
      // Simulate 5 seconds passing
      currentTime += 5000;
      
      expect(audioManager.getCurrentDuration()).toBe(5);
    });
  });

  describe('State change callbacks', () => {
    it('should notify multiple callbacks', async () => {
      const callback1 = vi.fn();
      const callback2 = vi.fn();

      audioManager.onRecordingStateChange(callback1);
      audioManager.onRecordingStateChange(callback2);

      await audioManager.startRecording();

      expect(callback1).toHaveBeenCalledWith(true);
      expect(callback2).toHaveBeenCalledWith(true);
    });

    it('should handle callback errors gracefully', async () => {
      const errorCallback = vi.fn().mockImplementation(() => {
        throw new Error('Callback error');
      });
      const normalCallback = vi.fn();

      audioManager.onRecordingStateChange(errorCallback);
      audioManager.onRecordingStateChange(normalCallback);

      const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

      await audioManager.startRecording();

      expect(errorCallback).toHaveBeenCalled();
      expect(normalCallback).toHaveBeenCalledWith(true);
      expect(consoleSpy).toHaveBeenCalledWith('Error in recording state change callback:', expect.any(Error));

      consoleSpy.mockRestore();
    });
  });

  describe('Stream ended handling', () => {
    it('should handle stream ending during recording', async () => {
      const stateChangeSpy = vi.fn();
      audioManager.onRecordingStateChange(stateChangeSpy);

      await audioManager.startRecording();
      expect(audioManager.isRecording()).toBe(true);

      // Get the actual stream from the mock and trigger ended event
      const getDisplayMediaMock = navigator.mediaDevices.getDisplayMedia as Mock;
      const mockStream = await getDisplayMediaMock.mock.results[0].value;
      const audioTrack = mockStream.getAudioTracks()[0];
      
      // Simulate stream ending by dispatching ended event
      audioTrack.dispatchEvent(new Event('ended'));

      // Wait for event handling
      await new Promise(resolve => setTimeout(resolve, 100));

      expect(audioManager.isRecording()).toBe(false);
      expect(stateChangeSpy).toHaveBeenCalledWith(false);
    });
  });

  describe('MIME type support', () => {
    it('should use supported MIME type', async () => {
      await audioManager.startRecording();
      
      // The MediaRecorder should be created with a supported MIME type
      // This is tested indirectly through successful recording start
      expect(audioManager.isRecording()).toBe(true);
    });

    it('should fallback to default MIME type when none supported', async () => {
      // Mock MediaRecorder.isTypeSupported to return false for all types
      const originalIsTypeSupported = MockMediaRecorder.isTypeSupported;
      MockMediaRecorder.isTypeSupported = vi.fn().mockReturnValue(false);

      await audioManager.startRecording();
      expect(audioManager.isRecording()).toBe(true);

      MockMediaRecorder.isTypeSupported = originalIsTypeSupported;
    });
  });

  describe('dispose', () => {
    it('should clean up resources when disposed', async () => {
      const stateChangeSpy = vi.fn();
      audioManager.onRecordingStateChange(stateChangeSpy);

      await audioManager.startRecording();
      expect(audioManager.isRecording()).toBe(true);

      audioManager.dispose();

      expect(audioManager.isRecording()).toBe(false);
      // Callbacks should be cleared
      expect(stateChangeSpy).toHaveBeenCalledTimes(1); // Only the initial start call
    });

    it('should handle dispose when not recording', () => {
      expect(() => audioManager.dispose()).not.toThrow();
    });
  });

  describe('Error scenarios', () => {
    it('should handle MediaRecorder creation failure', async () => {
      // Mock MediaRecorder constructor to throw
      const FailingMediaRecorder = vi.fn().mockImplementation(() => {
        throw new Error('MediaRecorder not supported');
      });
      FailingMediaRecorder.isTypeSupported = vi.fn().mockReturnValue(true);
      global.MediaRecorder = FailingMediaRecorder as any;

      await expect(audioManager.startRecording()).rejects.toThrow('Failed to start recording: MediaRecorder not supported');
    });

    it('should handle FileReader error during stop', async () => {
      // Mock FileReader to fail
      class FailingFileReader {
        result = null;
        onload: ((event: any) => void) | null = null;
        onerror: ((event: any) => void) | null = null;

        readAsDataURL(): void {
          setTimeout(() => {
            if (this.onerror) {
              this.onerror({} as any);
            }
          }, 50);
        }
      }
      
      global.FileReader = FailingFileReader as any;

      await audioManager.startRecording();
      
      // Wait for data to be recorded
      await new Promise(resolve => setTimeout(resolve, 150));
      
      await expect(audioManager.stopRecording()).rejects.toThrow('Failed to process recorded audio');
    });
  });
});