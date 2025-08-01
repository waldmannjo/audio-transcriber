import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { ElectronIPCClient, MockIPCClient, createIPCClient } from './ipc-client';
import { RecordingEntry, TranscriptionLanguage } from '../types/interfaces';

// Mock window.electronAPI
const mockElectronAPI = {
  startRecording: vi.fn(),
  stopRecording: vi.fn(),
  getRecordings: vi.fn(),
  getRecordingById: vi.fn(),
  deleteRecording: vi.fn(),
  transcribeRecording: vi.fn(),
  exportTranscript: vi.fn(),
  getTranscriptionJobStatus: vi.fn(),
  cancelTranscriptionJob: vi.fn(),
  getStorageStats: vi.fn(),
  checkStorageSpace: vi.fn(),
  cleanupOldRecordings: vi.fn(),
  onRecordingStarted: vi.fn(),
  onRecordingStopped: vi.fn(),
  onRecordingDurationUpdate: vi.fn(),
  onRecordingError: vi.fn(),
  onTranscriptionStarted: vi.fn(),
  onTranscriptionProgress: vi.fn(),
  onTranscriptionCompleted: vi.fn(),
  onTranscriptionError: vi.fn(),
  removeAllListeners: vi.fn(),
  removeListener: vi.fn(),
};

describe('IPC Client Tests', () => {
  describe('ElectronIPCClient', () => {
    let client: ElectronIPCClient;

    beforeEach(() => {
      // Mock window.electronAPI
      Object.defineProperty(window, 'electronAPI', {
        value: mockElectronAPI,
        writable: true,
      });
      
      // Reset all mocks
      vi.clearAllMocks();
      
      client = new ElectronIPCClient();
    });

    afterEach(() => {
      vi.restoreAllMocks();
    });

    describe('Constructor', () => {
      it('should throw error if electronAPI is not available', () => {
        // Temporarily store the original value
        const originalElectronAPI = window.electronAPI;
        
        // Set electronAPI to undefined
        (window as any).electronAPI = undefined;
        
        try {
          expect(() => new ElectronIPCClient()).toThrow('Electron API not available. Make sure the preload script is loaded.');
        } finally {
          // Restore the original value
          (window as any).electronAPI = originalElectronAPI;
        }
      });

      it('should initialize successfully when electronAPI is available', () => {
        expect(() => new ElectronIPCClient()).not.toThrow();
      });
    });

    describe('Recording Operations', () => {
      it('should start recording successfully', async () => {
        // Setup
        const expectedResult = { success: true };
        mockElectronAPI.startRecording.mockResolvedValue(expectedResult);

        // Execute
        const result = await client.startRecording();

        // Verify
        expect(mockElectronAPI.startRecording).toHaveBeenCalledOnce();
        expect(result).toEqual(expectedResult);
      });

      it('should handle start recording errors', async () => {
        // Setup
        const error = new Error('Permission denied');
        mockElectronAPI.startRecording.mockRejectedValue(error);

        // Execute & Verify
        await expect(client.startRecording()).rejects.toThrow('Failed to start recording: Permission denied');
      });

      it('should stop recording successfully', async () => {
        // Setup
        const expectedPath = '/path/to/recording.wav';
        mockElectronAPI.stopRecording.mockResolvedValue(expectedPath);

        // Execute
        const result = await client.stopRecording();

        // Verify
        expect(mockElectronAPI.stopRecording).toHaveBeenCalledOnce();
        expect(result).toBe(expectedPath);
      });

      it('should handle stop recording errors', async () => {
        // Setup
        const error = new Error('No recording in progress');
        mockElectronAPI.stopRecording.mockRejectedValue(error);

        // Execute & Verify
        await expect(client.stopRecording()).rejects.toThrow('Failed to stop recording: No recording in progress');
      });
    });

    describe('File Operations', () => {
      it('should get recordings successfully', async () => {
        // Setup
        const mockRecordings: RecordingEntry[] = [
          {
            id: 'recording-1',
            timestamp: new Date('2024-01-01T10:00:00Z'),
            duration: 120,
            audioFilePath: '/path/to/recording1.wav',
            transcriptFilePath: '/path/to/transcript1.json',
            language: TranscriptionLanguage.ENGLISH,
            title: 'Test Recording 1'
          }
        ];
        mockElectronAPI.getRecordings.mockResolvedValue(mockRecordings);

        // Execute
        const result = await client.getRecordings();

        // Verify
        expect(mockElectronAPI.getRecordings).toHaveBeenCalledOnce();
        expect(result).toEqual(mockRecordings);
      });

      it('should get recording by ID successfully', async () => {
        // Setup
        const recordingId = 'recording-1';
        const mockRecording: RecordingEntry = {
          id: recordingId,
          timestamp: new Date('2024-01-01T10:00:00Z'),
          duration: 120,
          audioFilePath: '/path/to/recording1.wav',
        };
        mockElectronAPI.getRecordingById.mockResolvedValue(mockRecording);

        // Execute
        const result = await client.getRecordingById(recordingId);

        // Verify
        expect(mockElectronAPI.getRecordingById).toHaveBeenCalledWith(recordingId);
        expect(result).toEqual(mockRecording);
      });

      it('should delete recording successfully', async () => {
        // Setup
        const recordingId = 'recording-1';
        const expectedResult = { success: true };
        mockElectronAPI.deleteRecording.mockResolvedValue(expectedResult);

        // Execute
        const result = await client.deleteRecording(recordingId);

        // Verify
        expect(mockElectronAPI.deleteRecording).toHaveBeenCalledWith(recordingId);
        expect(result).toEqual(expectedResult);
      });

      it('should handle file operation errors', async () => {
        // Setup
        const error = new Error('File not found');
        mockElectronAPI.getRecordings.mockRejectedValue(error);

        // Execute & Verify
        await expect(client.getRecordings()).rejects.toThrow('Failed to get recordings: File not found');
      });
    });

    describe('Transcription Operations', () => {
      it('should start transcription successfully', async () => {
        // Setup
        const recordingId = 'recording-1';
        const language = 'en';
        const expectedResult = { jobId: 'job-123', success: true };
        mockElectronAPI.transcribeRecording.mockResolvedValue(expectedResult);

        // Execute
        const result = await client.transcribeRecording(recordingId, language);

        // Verify
        expect(mockElectronAPI.transcribeRecording).toHaveBeenCalledWith(recordingId, language);
        expect(result).toEqual(expectedResult);
      });

      it('should export transcript successfully', async () => {
        // Setup
        const recordingId = 'recording-1';
        const format = 'txt';
        const expectedPath = '/path/to/transcript.txt';
        mockElectronAPI.exportTranscript.mockResolvedValue(expectedPath);

        // Execute
        const result = await client.exportTranscript(recordingId, format);

        // Verify
        expect(mockElectronAPI.exportTranscript).toHaveBeenCalledWith(recordingId, format);
        expect(result).toBe(expectedPath);
      });

      it('should get transcription job status successfully', async () => {
        // Setup
        const jobId = 'job-123';
        const mockJob = { id: jobId, status: 'processing', progress: 50 };
        mockElectronAPI.getTranscriptionJobStatus.mockResolvedValue(mockJob);

        // Execute
        const result = await client.getTranscriptionJobStatus(jobId);

        // Verify
        expect(mockElectronAPI.getTranscriptionJobStatus).toHaveBeenCalledWith(jobId);
        expect(result).toEqual(mockJob);
      });

      it('should cancel transcription job successfully', async () => {
        // Setup
        const jobId = 'job-123';
        const expectedResult = { cancelled: true };
        mockElectronAPI.cancelTranscriptionJob.mockResolvedValue(expectedResult);

        // Execute
        const result = await client.cancelTranscriptionJob(jobId);

        // Verify
        expect(mockElectronAPI.cancelTranscriptionJob).toHaveBeenCalledWith(jobId);
        expect(result).toEqual(expectedResult);
      });
    });

    describe('Storage Operations', () => {
      it('should get storage stats successfully', async () => {
        // Setup
        const mockStats = { totalRecordings: 5, totalSize: 1024000, totalDuration: 3600 };
        mockElectronAPI.getStorageStats.mockResolvedValue(mockStats);

        // Execute
        const result = await client.getStorageStats();

        // Verify
        expect(mockElectronAPI.getStorageStats).toHaveBeenCalledOnce();
        expect(result).toEqual(mockStats);
      });

      it('should check storage space successfully', async () => {
        // Setup
        const mockSpaceInfo = { isLowSpace: false, availableBytes: 10000000, usedBytes: 1000000 };
        mockElectronAPI.checkStorageSpace.mockResolvedValue(mockSpaceInfo);

        // Execute
        const result = await client.checkStorageSpace();

        // Verify
        expect(mockElectronAPI.checkStorageSpace).toHaveBeenCalledOnce();
        expect(result).toEqual(mockSpaceInfo);
      });

      it('should cleanup old recordings successfully', async () => {
        // Setup
        const options = { olderThanDays: 30, dryRun: true };
        const mockResult = { recordingsToDelete: [], totalSizeToFree: 0 };
        mockElectronAPI.cleanupOldRecordings.mockResolvedValue(mockResult);

        // Execute
        const result = await client.cleanupOldRecordings(options);

        // Verify
        expect(mockElectronAPI.cleanupOldRecordings).toHaveBeenCalledWith(options);
        expect(result).toEqual(mockResult);
      });
    });

    describe('Event Listeners', () => {
      it('should set up recording event listeners', () => {
        // Setup
        const callback = vi.fn();

        // Execute
        client.onRecordingStarted(callback);
        client.onRecordingStopped(callback);
        client.onRecordingDurationUpdate(callback);
        client.onRecordingError(callback);

        // Verify
        expect(mockElectronAPI.onRecordingStarted).toHaveBeenCalledWith(callback);
        expect(mockElectronAPI.onRecordingStopped).toHaveBeenCalledWith(callback);
        expect(mockElectronAPI.onRecordingDurationUpdate).toHaveBeenCalledWith(callback);
        expect(mockElectronAPI.onRecordingError).toHaveBeenCalledWith(callback);
      });

      it('should set up transcription event listeners', () => {
        // Setup
        const callback = vi.fn();

        // Execute
        client.onTranscriptionStarted(callback);
        client.onTranscriptionProgress(callback);
        client.onTranscriptionCompleted(callback);
        client.onTranscriptionError(callback);

        // Verify
        expect(mockElectronAPI.onTranscriptionStarted).toHaveBeenCalledWith(callback);
        expect(mockElectronAPI.onTranscriptionProgress).toHaveBeenCalledWith(callback);
        expect(mockElectronAPI.onTranscriptionCompleted).toHaveBeenCalledWith(callback);
        expect(mockElectronAPI.onTranscriptionError).toHaveBeenCalledWith(callback);
      });

      it('should manage event listeners', () => {
        // Setup
        const channel = 'test-channel';
        const callback = vi.fn();

        // Execute
        client.removeAllListeners(channel);
        client.removeListener(channel, callback);

        // Verify
        expect(mockElectronAPI.removeAllListeners).toHaveBeenCalledWith(channel);
        expect(mockElectronAPI.removeListener).toHaveBeenCalledWith(channel, callback);
      });
    });
  });

  describe('MockIPCClient', () => {
    let client: MockIPCClient;

    beforeEach(() => {
      client = new MockIPCClient();
    });

    describe('Recording Operations', () => {
      it('should start recording successfully', async () => {
        const result = await client.startRecording();
        expect(result).toEqual({ success: true });
      });

      it('should prevent starting recording when already recording', async () => {
        await client.startRecording();
        await expect(client.startRecording()).rejects.toThrow('Recording already in progress');
      });

      it('should stop recording successfully', async () => {
        await client.startRecording();
        const result = await client.stopRecording();
        expect(result).toBe('/mock/path/recording.wav');
      });

      it('should prevent stopping recording when not recording', async () => {
        await expect(client.stopRecording()).rejects.toThrow('No recording in progress');
      });
    });

    describe('File Operations', () => {
      it('should return empty recordings initially', async () => {
        const recordings = await client.getRecordings();
        expect(recordings).toEqual([]);
      });

      it('should add and retrieve mock recordings', async () => {
        const mockRecording: RecordingEntry = {
          id: 'test-recording',
          timestamp: new Date(),
          duration: 120,
          audioFilePath: '/mock/path/recording.wav',
        };

        client.addMockRecording(mockRecording);
        const recordings = await client.getRecordings();
        expect(recordings).toHaveLength(1);
        expect(recordings[0]).toEqual(mockRecording);
      });

      it('should get recording by ID', async () => {
        const mockRecording: RecordingEntry = {
          id: 'test-recording',
          timestamp: new Date(),
          duration: 120,
          audioFilePath: '/mock/path/recording.wav',
        };

        client.addMockRecording(mockRecording);
        const result = await client.getRecordingById('test-recording');
        expect(result).toEqual(mockRecording);
      });

      it('should return null for nonexistent recording', async () => {
        const result = await client.getRecordingById('nonexistent');
        expect(result).toBeNull();
      });

      it('should delete recording successfully', async () => {
        const mockRecording: RecordingEntry = {
          id: 'test-recording',
          timestamp: new Date(),
          duration: 120,
          audioFilePath: '/mock/path/recording.wav',
        };

        client.addMockRecording(mockRecording);
        const result = await client.deleteRecording('test-recording');
        expect(result).toEqual({ success: true });

        const recordings = await client.getRecordings();
        expect(recordings).toHaveLength(0);
      });

      it('should handle deleting nonexistent recording', async () => {
        await expect(client.deleteRecording('nonexistent')).rejects.toThrow('Recording not found');
      });
    });

    describe('Transcription Operations', () => {
      it('should start transcription successfully', async () => {
        const mockRecording: RecordingEntry = {
          id: 'test-recording',
          timestamp: new Date(),
          duration: 120,
          audioFilePath: '/mock/path/recording.wav',
        };

        client.addMockRecording(mockRecording);
        const result = await client.transcribeRecording('test-recording', 'en');
        
        expect(result.success).toBe(true);
        expect(result.jobId).toMatch(/^job-\d+$/);
      });

      it('should handle transcription of nonexistent recording', async () => {
        await expect(client.transcribeRecording('nonexistent', 'en')).rejects.toThrow('Recording not found');
      });

      it('should get transcription job status', async () => {
        const mockRecording: RecordingEntry = {
          id: 'test-recording',
          timestamp: new Date(),
          duration: 120,
          audioFilePath: '/mock/path/recording.wav',
        };

        client.addMockRecording(mockRecording);
        const { jobId } = await client.transcribeRecording('test-recording', 'en');
        
        const status = await client.getTranscriptionJobStatus(jobId);
        expect(status).toMatchObject({
          id: jobId,
          recordingId: 'test-recording',
          status: 'processing',
          progress: 0,
        });
      });

      it('should cancel transcription job', async () => {
        const mockRecording: RecordingEntry = {
          id: 'test-recording',
          timestamp: new Date(),
          duration: 120,
          audioFilePath: '/mock/path/recording.wav',
        };

        client.addMockRecording(mockRecording);
        const { jobId } = await client.transcribeRecording('test-recording', 'en');
        
        const result = await client.cancelTranscriptionJob(jobId);
        expect(result).toEqual({ cancelled: true });

        const status = await client.getTranscriptionJobStatus(jobId);
        expect(status.status).toBe('cancelled');
      });

      it('should export transcript successfully', async () => {
        const mockRecording: RecordingEntry = {
          id: 'test-recording',
          timestamp: new Date(),
          duration: 120,
          audioFilePath: '/mock/path/recording.wav',
          transcriptFilePath: '/mock/path/transcript.json',
        };

        client.addMockRecording(mockRecording);
        const result = await client.exportTranscript('test-recording', 'txt');
        expect(result).toBe('/mock/path/transcript.txt');
      });

      it('should handle export transcript for recording without transcript', async () => {
        const mockRecording: RecordingEntry = {
          id: 'test-recording',
          timestamp: new Date(),
          duration: 120,
          audioFilePath: '/mock/path/recording.wav',
        };

        client.addMockRecording(mockRecording);
        await expect(client.exportTranscript('test-recording', 'txt')).rejects.toThrow('Transcript not found');
      });
    });

    describe('Storage Operations', () => {
      it('should get storage stats', async () => {
        const mockRecording: RecordingEntry = {
          id: 'test-recording',
          timestamp: new Date(),
          duration: 120,
          audioFilePath: '/mock/path/recording.wav',
        };

        client.addMockRecording(mockRecording);
        const stats = await client.getStorageStats();
        
        expect(stats).toMatchObject({
          totalRecordings: 1,
          totalSize: 120000, // duration * 1000
          totalDuration: 120,
        });
      });

      it('should check storage space', async () => {
        const spaceInfo = await client.checkStorageSpace();
        expect(spaceInfo).toMatchObject({
          isLowSpace: false,
          availableBytes: expect.any(Number),
          usedBytes: expect.any(Number),
        });
      });

      it('should cleanup old recordings', async () => {
        const result = await client.cleanupOldRecordings({ olderThanDays: 30 });
        expect(result).toMatchObject({
          recordingsToDelete: [],
          totalSizeToFree: 0,
        });
      });
    });

    describe('Mock-specific methods', () => {
      it('should clear mock data', async () => {
        const mockRecording: RecordingEntry = {
          id: 'test-recording',
          timestamp: new Date(),
          duration: 120,
          audioFilePath: '/mock/path/recording.wav',
        };

        client.addMockRecording(mockRecording);
        client.clearMockData();
        
        await expect(client.getRecordings()).resolves.toEqual([]);
      });
    });
  });

  describe('createIPCClient factory', () => {
    it('should create ElectronIPCClient when electronAPI is available', () => {
      // Setup
      Object.defineProperty(window, 'electronAPI', {
        value: mockElectronAPI,
        writable: true,
      });

      // Execute
      const client = createIPCClient();

      // Verify
      expect(client).toBeInstanceOf(ElectronIPCClient);
    });

    it('should create MockIPCClient when electronAPI is not available', () => {
      // Temporarily store the original value
      const originalElectronAPI = window.electronAPI;
      
      // Set electronAPI to undefined
      (window as any).electronAPI = undefined;

      try {
        // Execute
        const client = createIPCClient();

        // Verify
        expect(client).toBeInstanceOf(MockIPCClient);
      } finally {
        // Restore the original value
        (window as any).electronAPI = originalElectronAPI;
      }
    });
  });
});