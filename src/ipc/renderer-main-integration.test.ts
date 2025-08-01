import { describe, it, expect, beforeEach, afterEach, vi, Mock } from 'vitest';
import { ElectronIPCClient } from './ipc-client';
import { RecordingEntry, TranscriptionLanguage, TranscriptionResult } from '../types/interfaces';

// Mock the electron API
const mockElectronAPI = {
  // Recording operations
  startRecording: vi.fn(),
  stopRecording: vi.fn(),
  
  // File operations
  getRecordings: vi.fn(),
  getRecordingById: vi.fn(),
  deleteRecording: vi.fn(),
  
  // Transcription operations
  transcribeRecording: vi.fn(),
  exportTranscript: vi.fn(),
  getTranscriptionJobStatus: vi.fn(),
  cancelTranscriptionJob: vi.fn(),
  
  // Storage operations
  getStorageStats: vi.fn(),
  checkStorageSpace: vi.fn(),
  cleanupOldRecordings: vi.fn(),
  
  // Event listeners
  onRecordingStarted: vi.fn(),
  onRecordingStopped: vi.fn(),
  onRecordingDurationUpdate: vi.fn(),
  onRecordingError: vi.fn(),
  onTranscriptionStarted: vi.fn(),
  onTranscriptionProgress: vi.fn(),
  onTranscriptionCompleted: vi.fn(),
  onTranscriptionError: vi.fn(),
  
  // Event management
  removeAllListeners: vi.fn(),
  removeListener: vi.fn(),
};

describe('Renderer-Main IPC Integration Tests', () => {
  let ipcClient: ElectronIPCClient;
  let eventCallbacks: Map<string, Function[]>;

  beforeEach(() => {
    // Reset all mocks
    vi.clearAllMocks();
    
    // Set up event callback tracking
    eventCallbacks = new Map();
    
    // Mock event listener registration to track callbacks
    const setupEventMock = (eventName: string) => {
      mockElectronAPI[eventName as keyof typeof mockElectronAPI] = vi.fn((callback: Function) => {
        if (!eventCallbacks.has(eventName)) {
          eventCallbacks.set(eventName, []);
        }
        eventCallbacks.get(eventName)!.push(callback);
      });
    };

    setupEventMock('onRecordingStarted');
    setupEventMock('onRecordingStopped');
    setupEventMock('onRecordingDurationUpdate');
    setupEventMock('onRecordingError');
    setupEventMock('onTranscriptionStarted');
    setupEventMock('onTranscriptionProgress');
    setupEventMock('onTranscriptionCompleted');
    setupEventMock('onTranscriptionError');

    // Mock window.electronAPI
    Object.defineProperty(window, 'electronAPI', {
      value: mockElectronAPI,
      writable: true,
      configurable: true,
    });

    ipcClient = new ElectronIPCClient();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  describe('End-to-End Recording Workflow', () => {
    it('should handle complete recording workflow with real-time updates', async () => {
      // Setup mock responses
      mockElectronAPI.startRecording.mockResolvedValue({ success: true });
      mockElectronAPI.stopRecording.mockResolvedValue('/path/to/recording.wav');

      // Set up event listeners
      const recordingStartedCallback = vi.fn();
      const recordingStoppedCallback = vi.fn();
      const durationUpdateCallback = vi.fn();

      ipcClient.onRecordingStarted(recordingStartedCallback);
      ipcClient.onRecordingStopped(recordingStoppedCallback);
      ipcClient.onRecordingDurationUpdate(durationUpdateCallback);

      // Start recording
      const startResult = await ipcClient.startRecording();
      expect(startResult).toEqual({ success: true });
      expect(mockElectronAPI.startRecording).toHaveBeenCalledOnce();

      // Simulate recording started event from main process
      const recordingStartedCallbacks = eventCallbacks.get('onRecordingStarted') || [];
      recordingStartedCallbacks.forEach(callback => callback());
      expect(recordingStartedCallback).toHaveBeenCalledOnce();

      // Simulate duration updates
      const durationCallbacks = eventCallbacks.get('onRecordingDurationUpdate') || [];
      durationCallbacks.forEach(callback => callback(30)); // 30 seconds
      expect(durationUpdateCallback).toHaveBeenCalledWith(30);

      // Stop recording
      const stopResult = await ipcClient.stopRecording();
      expect(stopResult).toBe('/path/to/recording.wav');
      expect(mockElectronAPI.stopRecording).toHaveBeenCalledOnce();

      // Simulate recording stopped event from main process
      const recordingStoppedCallbacks = eventCallbacks.get('onRecordingStopped') || [];
      recordingStoppedCallbacks.forEach(callback => callback('/path/to/recording.wav'));
      expect(recordingStoppedCallback).toHaveBeenCalledWith('/path/to/recording.wav');
    });

    it('should handle recording errors with proper error propagation', async () => {
      // Setup error scenario
      const recordingError = new Error('Permission denied');
      mockElectronAPI.startRecording.mockRejectedValue(recordingError);

      // Set up error event listener
      const errorCallback = vi.fn();
      ipcClient.onRecordingError(errorCallback);

      // Attempt to start recording
      await expect(ipcClient.startRecording()).rejects.toThrow('Failed to start recording: Permission denied');

      // Simulate error event from main process
      const errorCallbacks = eventCallbacks.get('onRecordingError') || [];
      errorCallbacks.forEach(callback => callback('Permission denied'));
      expect(errorCallback).toHaveBeenCalledWith('Permission denied');
    });
  });

  describe('End-to-End Transcription Workflow', () => {
    it('should handle complete transcription workflow with progress updates', async () => {
      // Setup mock data
      const recordingId = 'recording-123';
      const jobId = 'job-456';
      const mockRecording: RecordingEntry = {
        id: recordingId,
        timestamp: new Date('2024-01-01T10:00:00Z'),
        duration: 120,
        audioFilePath: '/path/to/recording.wav',
      };
      const mockTranscriptionResult: TranscriptionResult = {
        text: 'Hello world, this is a test transcription.',
        confidence: 0.95,
        language: 'en',
        segments: [
          { start: 0, end: 2, text: 'Hello world,', confidence: 0.98 },
          { start: 2, end: 5, text: 'this is a test transcription.', confidence: 0.92 }
        ]
      };

      // Setup mock responses
      mockElectronAPI.getRecordingById.mockResolvedValue(mockRecording);
      mockElectronAPI.transcribeRecording.mockResolvedValue({ jobId, success: true });
      mockElectronAPI.getTranscriptionJobStatus.mockResolvedValue({
        id: jobId,
        recordingId,
        status: 'completed',
        progress: 100,
        result: mockTranscriptionResult
      });

      // Set up event listeners
      const transcriptionStartedCallback = vi.fn();
      const transcriptionProgressCallback = vi.fn();
      const transcriptionCompletedCallback = vi.fn();

      ipcClient.onTranscriptionStarted(transcriptionStartedCallback);
      ipcClient.onTranscriptionProgress(transcriptionProgressCallback);
      ipcClient.onTranscriptionCompleted(transcriptionCompletedCallback);

      // Get recording details
      const recording = await ipcClient.getRecordingById(recordingId);
      expect(recording).toEqual(mockRecording);

      // Start transcription
      const transcriptionResult = await ipcClient.transcribeRecording(recordingId, 'en');
      expect(transcriptionResult).toEqual({ jobId, success: true });
      expect(mockElectronAPI.transcribeRecording).toHaveBeenCalledWith(recordingId, 'en');

      // Simulate transcription started event
      const startedCallbacks = eventCallbacks.get('onTranscriptionStarted') || [];
      startedCallbacks.forEach(callback => callback(recordingId));
      expect(transcriptionStartedCallback).toHaveBeenCalledWith(recordingId);

      // Simulate progress updates
      const progressCallbacks = eventCallbacks.get('onTranscriptionProgress') || [];
      progressCallbacks.forEach(callback => callback(recordingId, 25));
      progressCallbacks.forEach(callback => callback(recordingId, 50));
      progressCallbacks.forEach(callback => callback(recordingId, 75));
      expect(transcriptionProgressCallback).toHaveBeenCalledTimes(3);
      expect(transcriptionProgressCallback).toHaveBeenNthCalledWith(1, recordingId, 25);
      expect(transcriptionProgressCallback).toHaveBeenNthCalledWith(2, recordingId, 50);
      expect(transcriptionProgressCallback).toHaveBeenNthCalledWith(3, recordingId, 75);

      // Simulate transcription completed event
      const completedCallbacks = eventCallbacks.get('onTranscriptionCompleted') || [];
      completedCallbacks.forEach(callback => callback(recordingId, mockTranscriptionResult));
      expect(transcriptionCompletedCallback).toHaveBeenCalledWith(recordingId, mockTranscriptionResult);

      // Check job status
      const jobStatus = await ipcClient.getTranscriptionJobStatus(jobId);
      expect(jobStatus.status).toBe('completed');
      expect(jobStatus.result).toEqual(mockTranscriptionResult);
    });

    it('should handle transcription errors with proper error handling', async () => {
      // Setup error scenario
      const recordingId = 'recording-123';
      const jobId = 'job-456';
      const errorMessage = 'Model loading failed';

      mockElectronAPI.transcribeRecording.mockResolvedValue({ jobId, success: true });

      // Set up error event listener
      const transcriptionErrorCallback = vi.fn();
      ipcClient.onTranscriptionError(transcriptionErrorCallback);

      // Start transcription
      await ipcClient.transcribeRecording(recordingId, 'en');

      // Simulate transcription error event
      const errorCallbacks = eventCallbacks.get('onTranscriptionError') || [];
      errorCallbacks.forEach(callback => callback(recordingId, errorMessage));
      expect(transcriptionErrorCallback).toHaveBeenCalledWith(recordingId, errorMessage);
    });

    it('should handle transcription cancellation', async () => {
      // Setup
      const jobId = 'job-456';
      mockElectronAPI.cancelTranscriptionJob.mockResolvedValue({ cancelled: true });

      // Cancel transcription
      const result = await ipcClient.cancelTranscriptionJob(jobId);
      expect(result).toEqual({ cancelled: true });
      expect(mockElectronAPI.cancelTranscriptionJob).toHaveBeenCalledWith(jobId);
    });
  });

  describe('File Management Integration', () => {
    it('should handle complete file management workflow', async () => {
      // Setup mock data
      const mockRecordings: RecordingEntry[] = [
        {
          id: 'recording-1',
          timestamp: new Date('2024-01-01T10:00:00Z'),
          duration: 120,
          audioFilePath: '/path/to/recording1.wav',
          transcriptFilePath: '/path/to/transcript1.json',
          language: TranscriptionLanguage.ENGLISH,
          title: 'Meeting Recording 1'
        },
        {
          id: 'recording-2',
          timestamp: new Date('2024-01-01T11:00:00Z'),
          duration: 180,
          audioFilePath: '/path/to/recording2.wav',
          language: TranscriptionLanguage.GERMAN,
          title: 'Meeting Recording 2'
        }
      ];

      // Setup mock responses
      mockElectronAPI.getRecordings.mockResolvedValue(mockRecordings);
      mockElectronAPI.getRecordingById.mockResolvedValue(mockRecordings[0]);
      mockElectronAPI.deleteRecording.mockResolvedValue({ success: true });
      mockElectronAPI.exportTranscript.mockResolvedValue('/path/to/exported/transcript.txt');

      // Get all recordings
      const recordings = await ipcClient.getRecordings();
      expect(recordings).toEqual(mockRecordings);
      expect(recordings).toHaveLength(2);

      // Get specific recording
      const recording = await ipcClient.getRecordingById('recording-1');
      expect(recording).toEqual(mockRecordings[0]);

      // Export transcript
      const exportPath = await ipcClient.exportTranscript('recording-1', 'txt');
      expect(exportPath).toBe('/path/to/exported/transcript.txt');
      expect(mockElectronAPI.exportTranscript).toHaveBeenCalledWith('recording-1', 'txt');

      // Delete recording
      const deleteResult = await ipcClient.deleteRecording('recording-1');
      expect(deleteResult).toEqual({ success: true });
      expect(mockElectronAPI.deleteRecording).toHaveBeenCalledWith('recording-1');
    });

    it('should handle storage management operations', async () => {
      // Setup mock data
      const mockRecording: RecordingEntry = {
        id: 'recording-1',
        timestamp: new Date('2024-01-01T10:00:00Z'),
        duration: 120,
        audioFilePath: '/path/to/recording1.wav',
        transcriptFilePath: '/path/to/transcript1.json',
        language: TranscriptionLanguage.ENGLISH,
        title: 'Old Recording'
      };
      
      const mockStorageStats = {
        totalRecordings: 10,
        totalSize: 1024 * 1024 * 500, // 500MB
        totalDuration: 7200 // 2 hours
      };
      const mockSpaceInfo = {
        isLowSpace: true,
        availableBytes: 1024 * 1024 * 512, // 512MB
        usedBytes: 1024 * 1024 * 500, // 500MB
        warningMessage: 'Storage space is running low',
        recommendedCleanup: [mockRecording]
      };
      const mockCleanupResult = {
        recordingsToDelete: [mockRecording],
        totalSizeToFree: 1024 * 1024 * 50, // 50MB
        deletedRecordings: ['recording-1']
      };

      // Setup mock responses
      mockElectronAPI.getStorageStats.mockResolvedValue(mockStorageStats);
      mockElectronAPI.checkStorageSpace.mockResolvedValue(mockSpaceInfo);
      mockElectronAPI.cleanupOldRecordings.mockResolvedValue(mockCleanupResult);

      // Get storage stats
      const stats = await ipcClient.getStorageStats();
      expect(stats).toEqual(mockStorageStats);

      // Check storage space
      const spaceInfo = await ipcClient.checkStorageSpace();
      expect(spaceInfo).toEqual(mockSpaceInfo);
      expect(spaceInfo.isLowSpace).toBe(true);

      // Cleanup old recordings
      const cleanupOptions = { olderThanDays: 30, dryRun: false };
      const cleanupResult = await ipcClient.cleanupOldRecordings(cleanupOptions);
      expect(cleanupResult).toEqual(mockCleanupResult);
      expect(mockElectronAPI.cleanupOldRecordings).toHaveBeenCalledWith(cleanupOptions);
    });
  });

  describe('Event Management', () => {
    it('should properly manage event listeners', () => {
      // Set up multiple event listeners
      const callback1 = vi.fn();
      const callback2 = vi.fn();
      const callback3 = vi.fn();

      ipcClient.onRecordingStarted(callback1);
      ipcClient.onRecordingDurationUpdate(callback2);
      ipcClient.onTranscriptionProgress(callback3);

      // Verify listeners were registered
      expect(mockElectronAPI.onRecordingStarted).toHaveBeenCalledWith(callback1);
      expect(mockElectronAPI.onRecordingDurationUpdate).toHaveBeenCalledWith(callback2);
      expect(mockElectronAPI.onTranscriptionProgress).toHaveBeenCalledWith(callback3);

      // Test removing all listeners for a channel
      ipcClient.removeAllListeners('recording-started');
      expect(mockElectronAPI.removeAllListeners).toHaveBeenCalledWith('recording-started');

      // Test removing specific listener
      ipcClient.removeListener('recording-duration-update', callback2);
      expect(mockElectronAPI.removeListener).toHaveBeenCalledWith('recording-duration-update', callback2);
    });

    it('should handle multiple simultaneous event listeners', () => {
      // Set up multiple listeners for the same event
      const callback1 = vi.fn();
      const callback2 = vi.fn();
      const callback3 = vi.fn();

      ipcClient.onRecordingStarted(callback1);
      ipcClient.onRecordingStarted(callback2);
      ipcClient.onRecordingStarted(callback3);

      // Verify all listeners were registered
      expect(mockElectronAPI.onRecordingStarted).toHaveBeenCalledTimes(3);
      expect(mockElectronAPI.onRecordingStarted).toHaveBeenNthCalledWith(1, callback1);
      expect(mockElectronAPI.onRecordingStarted).toHaveBeenNthCalledWith(2, callback2);
      expect(mockElectronAPI.onRecordingStarted).toHaveBeenNthCalledWith(3, callback3);

      // Simulate event and verify all callbacks are called
      const startedCallbacks = eventCallbacks.get('onRecordingStarted') || [];
      startedCallbacks.forEach(callback => callback());

      expect(callback1).toHaveBeenCalledOnce();
      expect(callback2).toHaveBeenCalledOnce();
      expect(callback3).toHaveBeenCalledOnce();
    });
  });

  describe('Error Handling and Recovery', () => {
    it('should handle IPC communication failures gracefully', async () => {
      // Setup IPC failure scenarios
      mockElectronAPI.getRecordings.mockRejectedValue(new Error('IPC communication failed'));
      mockElectronAPI.startRecording.mockRejectedValue(new Error('Main process not responding'));

      // Test error handling for different operations
      await expect(ipcClient.getRecordings()).rejects.toThrow('Failed to get recordings: IPC communication failed');
      await expect(ipcClient.startRecording()).rejects.toThrow('Failed to start recording: Main process not responding');
    });

    it('should handle service unavailability errors', async () => {
      // Setup service unavailability scenarios
      mockElectronAPI.transcribeRecording.mockRejectedValue(new Error('TranscriptionService not initialized'));
      mockElectronAPI.deleteRecording.mockRejectedValue(new Error('FileManager not initialized'));

      // Test error handling
      await expect(ipcClient.transcribeRecording('recording-1', 'en')).rejects.toThrow('Failed to start transcription: TranscriptionService not initialized');
      await expect(ipcClient.deleteRecording('recording-1')).rejects.toThrow('Failed to delete recording: FileManager not initialized');
    });

    it('should handle network and timeout errors', async () => {
      // Setup timeout scenarios
      mockElectronAPI.exportTranscript.mockRejectedValue(new Error('Operation timed out'));
      mockElectronAPI.cleanupOldRecordings.mockRejectedValue(new Error('Network error'));

      // Test error handling
      await expect(ipcClient.exportTranscript('recording-1', 'txt')).rejects.toThrow('Failed to export transcript: Operation timed out');
      await expect(ipcClient.cleanupOldRecordings({ olderThanDays: 30 })).rejects.toThrow('Failed to cleanup old recordings: Network error');
    });
  });

  describe('Performance and Concurrency', () => {
    it('should handle concurrent IPC operations', async () => {
      // Setup mock responses for concurrent operations
      mockElectronAPI.getRecordings.mockResolvedValue([]);
      mockElectronAPI.getStorageStats.mockResolvedValue({ totalRecordings: 0, totalSize: 0, totalDuration: 0 });
      mockElectronAPI.checkStorageSpace.mockResolvedValue({ isLowSpace: false, availableBytes: 1000000, usedBytes: 0 });

      // Execute multiple operations concurrently
      const operations = [
        ipcClient.getRecordings(),
        ipcClient.getStorageStats(),
        ipcClient.checkStorageSpace(),
      ];

      const results = await Promise.all(operations);

      // Verify all operations completed successfully
      expect(results).toHaveLength(3);
      expect(results[0]).toEqual([]);
      expect(results[1]).toMatchObject({ totalRecordings: 0 });
      expect(results[2]).toMatchObject({ isLowSpace: false });

      // Verify all IPC calls were made
      expect(mockElectronAPI.getRecordings).toHaveBeenCalledOnce();
      expect(mockElectronAPI.getStorageStats).toHaveBeenCalledOnce();
      expect(mockElectronAPI.checkStorageSpace).toHaveBeenCalledOnce();
    });

    it('should handle rapid event updates without blocking', () => {
      // Set up event listener
      const progressCallback = vi.fn();
      ipcClient.onTranscriptionProgress(progressCallback);

      // Simulate rapid progress updates
      const progressCallbacks = eventCallbacks.get('onTranscriptionProgress') || [];
      const recordingId = 'recording-1';
      
      // Simulate 100 rapid progress updates
      for (let i = 0; i <= 100; i++) {
        progressCallbacks.forEach(callback => callback(recordingId, i));
      }

      // Verify all updates were handled
      expect(progressCallback).toHaveBeenCalledTimes(101); // 0 to 100 inclusive
      expect(progressCallback).toHaveBeenLastCalledWith(recordingId, 100);
    });
  });
});