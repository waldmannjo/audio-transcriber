// Unit tests for AudioFormatHandler service

import { describe, it, expect, beforeEach, afterEach, vi, Mock } from 'vitest';
import { 
  AudioFormatHandlerImpl, 
  createAudioFormatHandler, 
  AudioFormat, 
  AudioFormatOptions 
} from './AudioFormatHandler';

// Mock AudioContext
class MockAudioContext {
  state: 'suspended' | 'running' | 'closed' = 'running';
  sampleRate = 44100;

  async resume(): Promise<void> {
    this.state = 'running';
  }

  async close(): Promise<void> {
    this.state = 'closed';
  }

  async decodeAudioData(audioData: ArrayBuffer): Promise<AudioBuffer> {
    // Mock AudioBuffer
    return {
      sampleRate: 44100,
      length: 44100, // 1 second
      duration: 1,
      numberOfChannels: 2,
      getChannelData: (channel: number) => new Float32Array(44100).fill(0.5)
    } as AudioBuffer;
  }

  createBuffer(numberOfChannels: number, length: number, sampleRate: number): AudioBuffer {
    return {
      sampleRate,
      length,
      duration: length / sampleRate,
      numberOfChannels,
      getChannelData: (channel: number) => new Float32Array(length).fill(0)
    } as AudioBuffer;
  }
}

// Mock Blob with arrayBuffer method
class MockBlob extends Blob {
  constructor(blobParts?: BlobPart[], options?: BlobPropertyBag) {
    super(blobParts, options);
  }

  arrayBuffer(): Promise<ArrayBuffer> {
    // Return a mock ArrayBuffer
    const buffer = new ArrayBuffer(1024);
    return Promise.resolve(buffer);
  }
}

// Mock Audio element
class MockAudio {
  src = '';
  duration = 0;
  private eventListeners: { [key: string]: EventListener[] } = {};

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

  // Simulate successful loading
  simulateLoad(duration = 10): void {
    this.duration = duration;
    setTimeout(() => {
      this.dispatchEvent(new Event('loadedmetadata'));
    }, 10);
  }

  // Simulate error
  simulateError(): void {
    setTimeout(() => {
      this.dispatchEvent(new Event('error'));
    }, 10);
  }
}

// Mock MediaRecorder
class MockMediaRecorder {
  state: 'inactive' | 'recording' | 'paused' = 'inactive';
  ondataavailable: ((event: any) => void) | null = null;
  onstop: (() => void) | null = null;
  onerror: ((error: any) => void) | null = null;

  constructor(public stream: MediaStream, public options?: MediaRecorderOptions) {}

  start(): void {
    this.state = 'recording';
    // Simulate data available
    setTimeout(() => {
      if (this.ondataavailable) {
        this.ondataavailable({
          data: new Blob(['mock webm data'], { type: 'audio/webm' })
        });
      }
    }, 50);
  }

  stop(): void {
    this.state = 'inactive';
    setTimeout(() => {
      if (this.onstop) {
        this.onstop();
      }
    }, 10);
  }

  static isTypeSupported(mimeType: string): boolean {
    return mimeType.includes('webm') || mimeType.includes('wav');
  }
}

// Mock URL
const mockURL = {
  createObjectURL: vi.fn().mockReturnValue('blob:mock-url'),
  revokeObjectURL: vi.fn()
};

// Setup global mocks
beforeEach(() => {
  global.AudioContext = MockAudioContext as any;
  global.webkitAudioContext = MockAudioContext as any;
  global.Audio = MockAudio as any;
  global.MediaRecorder = MockMediaRecorder as any;
  global.URL = mockURL as any;
  global.MediaStream = class MockMediaStream {} as any;
  global.Blob = MockBlob as any;
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('AudioFormatHandler', () => {
  let formatHandler: AudioFormatHandlerImpl;

  beforeEach(() => {
    formatHandler = new AudioFormatHandlerImpl();
  });

  afterEach(() => {
    formatHandler.dispose();
  });

  describe('Factory function', () => {
    it('should create an AudioFormatHandler instance', () => {
      const handler = createAudioFormatHandler();
      expect(handler).toBeDefined();
      expect(typeof handler.convertAudio).toBe('function');
      expect(typeof handler.getSupportedFormats).toBe('function');
      expect(typeof handler.getOptimalFormat).toBe('function');
      expect(typeof handler.validateAudioBlob).toBe('function');
      expect(typeof handler.repairCorruptedAudio).toBe('function');
    });
  });

  describe('getSupportedFormats', () => {
    it('should return supported audio formats', () => {
      const formats = formatHandler.getSupportedFormats();
      expect(formats).toBeInstanceOf(Array);
      expect(formats.length).toBeGreaterThan(0);
      expect(formats).toContain(AudioFormat.WAV); // WAV should always be supported
    });

    it('should include WebM if supported', () => {
      const formats = formatHandler.getSupportedFormats();
      expect(formats).toContain(AudioFormat.WEBM);
    });
  });

  describe('getOptimalFormat', () => {
    it('should return WebM as optimal format when supported', () => {
      const optimal = formatHandler.getOptimalFormat();
      expect(optimal).toBe(AudioFormat.WEBM);
    });

    it('should fallback to WAV if WebM not supported', () => {
      // Mock MediaRecorder to not support WebM
      MockMediaRecorder.isTypeSupported = vi.fn().mockImplementation((mimeType: string) => {
        return !mimeType.includes('webm');
      });

      const optimal = formatHandler.getOptimalFormat();
      expect(optimal).toBe(AudioFormat.WAV);
    });
  });

  describe('validateAudioBlob', () => {
    it('should validate a valid audio blob', async () => {
      const blob = new Blob(['mock audio data'], { type: 'audio/webm' });
      
      // Mock Audio to simulate successful load
      const originalAudio = global.Audio;
      global.Audio = class extends MockAudio {
        set src(value: string) {
          this.simulateLoad(5);
        }
      } as any;

      const isValid = await formatHandler.validateAudioBlob(blob);
      expect(isValid).toBe(true);

      global.Audio = originalAudio;
    });

    it('should reject invalid audio blob', async () => {
      const blob = new Blob(['invalid data'], { type: 'text/plain' });
      
      const isValid = await formatHandler.validateAudioBlob(blob);
      expect(isValid).toBe(false);
    });

    it('should reject empty blob', async () => {
      const blob = new Blob([], { type: 'audio/webm' });
      
      const isValid = await formatHandler.validateAudioBlob(blob);
      expect(isValid).toBe(false);
    });

    it('should handle audio loading errors', async () => {
      const blob = new Blob(['corrupted audio'], { type: 'audio/webm' });
      
      // Mock Audio to simulate error
      const originalAudio = global.Audio;
      global.Audio = class extends MockAudio {
        set src(value: string) {
          this.simulateError();
        }
      } as any;

      const isValid = await formatHandler.validateAudioBlob(blob);
      expect(isValid).toBe(false);

      global.Audio = originalAudio;
    });
  });

  describe('convertAudio', () => {
    it('should convert audio to WAV format', async () => {
      const inputBlob = new MockBlob(['mock webm data'], { type: 'audio/webm' });
      const options: AudioFormatOptions = {
        format: AudioFormat.WAV,
        sampleRate: 44100,
        channels: 2
      };

      // Mock Audio for validation and duration
      const originalAudio = global.Audio;
      global.Audio = class extends MockAudio {
        set src(value: string) {
          this.simulateLoad(5);
        }
      } as any;

      const result = await formatHandler.convertAudio(inputBlob, options);

      expect(result.format).toBe(AudioFormat.WAV);
      expect(result.blob).toBeInstanceOf(Blob);
      expect(result.blob.type).toBe('audio/wav');
      expect(result.size).toBeGreaterThan(0);
      expect(result.duration).toBeGreaterThan(0);

      global.Audio = originalAudio;
    });

    it('should return same blob if format matches', async () => {
      const inputBlob = new MockBlob(['mock wav data'], { type: 'audio/wav' });
      const options: AudioFormatOptions = {
        format: AudioFormat.WAV
      };

      // Mock Audio to simulate successful validation
      const originalAudio = global.Audio;
      global.Audio = class extends MockAudio {
        set src(value: string) {
          this.simulateLoad(3);
        }
      } as any;

      const result = await formatHandler.convertAudio(inputBlob, options);

      expect(result.format).toBe(AudioFormat.WAV);
      expect(result.blob).toBe(inputBlob);

      global.Audio = originalAudio;
    });

    it('should throw error for invalid input blob', async () => {
      const invalidBlob = new MockBlob([], { type: 'audio/webm' });
      const options: AudioFormatOptions = {
        format: AudioFormat.WAV
      };

      await expect(formatHandler.convertAudio(invalidBlob, options)).rejects.toThrow('Invalid audio blob provided');
    });

    it('should throw error for MP3 conversion (not implemented)', async () => {
      const inputBlob = new MockBlob(['mock webm data'], { type: 'audio/webm' });
      const options: AudioFormatOptions = {
        format: AudioFormat.MP3
      };

      // Mock Audio for validation
      const originalAudio = global.Audio;
      global.Audio = class extends MockAudio {
        set src(value: string) {
          this.simulateLoad(3);
        }
      } as any;

      await expect(formatHandler.convertAudio(inputBlob, options)).rejects.toThrow('MP3 conversion requires additional encoding library');

      global.Audio = originalAudio;
    });

    it('should handle corrupted audio blob', async () => {
      const corruptedBlob = new MockBlob(['corrupted'], { type: 'audio/webm' });
      const options: AudioFormatOptions = {
        format: AudioFormat.WAV
      };

      // Mock Audio to fail validation
      const originalAudio = global.Audio;
      global.Audio = class extends MockAudio {
        set src(value: string) {
          this.simulateError();
        }
      } as any;

      await expect(formatHandler.convertAudio(corruptedBlob, options)).rejects.toThrow('Audio blob is corrupted or invalid');

      global.Audio = originalAudio;
    });
  });

  describe('repairCorruptedAudio', () => {
    it('should repair corrupted audio by re-encoding', async () => {
      const corruptedBlob = new MockBlob(['corrupted audio'], { type: 'audio/webm' });

      const repairedBlob = await formatHandler.repairCorruptedAudio(corruptedBlob);

      expect(repairedBlob).toBeInstanceOf(Blob);
      expect(repairedBlob.type).toBe('audio/wav');
      expect(repairedBlob.size).toBeGreaterThan(0);
    });

    it('should handle complete repair failure', async () => {
      const corruptedBlob = new MockBlob(['completely corrupted'], { type: 'audio/webm' });

      // Mock AudioContext to fail decoding
      const originalAudioContext = global.AudioContext;
      global.AudioContext = class extends MockAudioContext {
        async decodeAudioData(): Promise<AudioBuffer> {
          throw new Error('Decode failed');
        }
      } as any;

      const repairedBlob = await formatHandler.repairCorruptedAudio(corruptedBlob);

      // Should return a silence audio file as fallback
      expect(repairedBlob).toBeInstanceOf(Blob);
      expect(repairedBlob.type).toBe('audio/wav');

      global.AudioContext = originalAudioContext;
    });

    it('should throw error if repair completely fails', async () => {
      const corruptedBlob = new MockBlob(['corrupted'], { type: 'audio/webm' });

      // Mock AudioContext to fail completely
      const originalAudioContext = global.AudioContext;
      global.AudioContext = class {
        constructor() {
          throw new Error('AudioContext creation failed');
        }
      } as any;

      await expect(formatHandler.repairCorruptedAudio(corruptedBlob)).rejects.toThrow('Audio repair failed');

      global.AudioContext = originalAudioContext;
    });
  });

  describe('WebM conversion', () => {
    it('should convert to WebM format', async () => {
      const inputBlob = new MockBlob(['mock wav data'], { type: 'audio/wav' });
      const options: AudioFormatOptions = {
        format: AudioFormat.WEBM,
        bitRate: 128000
      };

      // Mock Audio for validation and duration
      const originalAudio = global.Audio;
      global.Audio = class extends MockAudio {
        set src(value: string) {
          this.simulateLoad(2);
        }
      } as any;

      const result = await formatHandler.convertAudio(inputBlob, options);

      expect(result.format).toBe(AudioFormat.WEBM);
      expect(result.blob).toBeInstanceOf(Blob);

      global.Audio = originalAudio;
    });

    it('should return same blob if already WebM', async () => {
      const inputBlob = new MockBlob(['mock webm data'], { type: 'audio/webm' });
      const options: AudioFormatOptions = {
        format: AudioFormat.WEBM
      };

      // Mock Audio for validation
      const originalAudio = global.Audio;
      global.Audio = class extends MockAudio {
        set src(value: string) {
          this.simulateLoad(2);
        }
      } as any;

      const result = await formatHandler.convertAudio(inputBlob, options);

      expect(result.blob).toBe(inputBlob);

      global.Audio = originalAudio;
    });
  });

  describe('dispose', () => {
    it('should clean up AudioContext when disposed', () => {
      const mockClose = vi.fn();
      
      // Create a format handler and trigger AudioContext creation
      const handler = new AudioFormatHandlerImpl();
      
      // Mock the AudioContext
      const mockAudioContext = {
        close: mockClose,
        state: 'running'
      };
      
      // Access private property for testing
      (handler as any).audioContext = mockAudioContext;
      
      handler.dispose();
      
      expect(mockClose).toHaveBeenCalled();
    });

    it('should handle dispose when no AudioContext exists', () => {
      const handler = new AudioFormatHandlerImpl();
      expect(() => handler.dispose()).not.toThrow();
    });
  });

  describe('Error handling', () => {
    it('should handle unsupported format conversion', async () => {
      const inputBlob = new MockBlob(['mock data'], { type: 'audio/webm' });
      const options: AudioFormatOptions = {
        format: 'unsupported' as AudioFormat
      };

      // Mock Audio for validation
      const originalAudio = global.Audio;
      global.Audio = class extends MockAudio {
        set src(value: string) {
          this.simulateLoad(1);
        }
      } as any;

      await expect(formatHandler.convertAudio(inputBlob, options)).rejects.toThrow('Unsupported audio format');

      global.Audio = originalAudio;
    });

    it('should handle AudioContext creation failure', async () => {
      const inputBlob = new MockBlob(['mock data'], { type: 'audio/webm' });
      const options: AudioFormatOptions = {
        format: AudioFormat.WAV
      };

      // Mock Audio for validation first
      const originalAudio = global.Audio;
      global.Audio = class extends MockAudio {
        set src(value: string) {
          this.simulateLoad(1);
        }
      } as any;

      // Mock AudioContext to fail
      const originalAudioContext = global.AudioContext;
      global.AudioContext = class {
        constructor() {
          throw new Error('AudioContext not supported');
        }
      } as any;

      await expect(formatHandler.convertAudio(inputBlob, options)).rejects.toThrow('Audio conversion failed');

      global.AudioContext = originalAudioContext;
      global.Audio = originalAudio;
    });
  });
});