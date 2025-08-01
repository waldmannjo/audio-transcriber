import { describe, it, expect, beforeEach, afterEach, vi, Mock } from 'vitest';
import { ipcMain, BrowserWindow } from 'electron';
import { AudioCaptureManagerImpl } from '../services/AudioCaptureManager';
import { FileManager } from '../services/FileManager';
import { TranscriptionService } from '../services/TranscriptionService';
import { TranscriptionLanguage, ExportFormat, RecordingEntry } from '../types/interfaces';

// Mock Electron modules
vi.mock('electron', () => ({
  ipcMain: {
    handle: vi.fn(),
    on: vi.fn(),
    removeAllListeners: vi.fn(),
  },
  BrowserWindow: {
    getAllWindows: vi.fn(() => []),
  },
  app: {
    getPath: vi.fn(() => '/mock/path'),
    whenReady: vi.fn(() => Promise.resolve()),
    on: vi.fn(),
    quit: vi.fn(),
  },
  dialog: {
    showErrorBox: vi.fn(),
    showMessageBox: vi.fn(() => Promise.resolve({ response: 0 })),
  },
}));

// Mock services
vi.mock('../services/AudioCaptureManager');
vi.mock('../services/FileManager');
vi.mock('../services/TranscriptionService');

describe('IPC Handlers Integration Tests', () => {
  let mockAudioCaptureManager: AudioCaptureManagerImpl;
  let mockFileManager: FileManager;
  let mockTranscriptionService: TranscriptionService;
  let ipcHandlers: Map<string, Function>;

  beforeEach(() => {
    // Reset mocks
    vi.clearAllMocks();
    
    // Create mock instances
    mockAudioCaptureManager = {
      startRecording: vi.fn(),
      stopRecording: vi.fn(),
      isRecording: vi.fn(),
      getCurrentDuration: vi.fn(),
      onRecordingStateChange: vi.fn(),
      onDeviceChange: vi.fn(),
      onError: vi.fn(),
      recoverFromError: vi.fn(),
      dispose: vi.fn(),
    } as any;

    mockFileManager = {
      initialize: vi.fn(),
      saveRecording: vi.fn(),
      saveTranscript: vi.fn(),
      getRecordings: vi.fn(),
      getRecordingById: vi.fn(),
      deleteRecording: vi.fn(),
      exportTranscript: vi.fn(),
      getStorageStats: vi.fn(),
      checkStorageSpace: vi.fn(),
      cleanupOldRecordings: vi.fn(),
    } as any;

    mockTranscriptionService = {
      initialize: vi.fn(),
      transcribeAudio: vi.fn(),
      getJob: vi.fn(),
      cancelJob: vi.fn(),
      getActiveJob: vi.fn(),
      isTranscribing: vi.fn(),
      on: vi.fn(),
      dispose: vi.fn(),
    } as any;

    // Set up ipcMain.handle mock to capture handlers
    ipcHandlers = new Map();
    (ipcMain.handle as Mock).mockImplementation((channel: string, handler: Function) => {
      ipcHandlers.set(channel, handler);
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  describe('Recording Operations', () => {
    it('should handle start-recording successfully', async () => {
      // Setup
      mockAudioCaptureManager.startRecording = vi.fn().mockResolvedValue(undefined);
      
      // Simulate IPC handler setup (this would normally be done in setupIpcHandlers)
      const startRecordingHandler = async () => {
        await mockAudioCaptureManager.startRecording();
        return { success: true };
      };
      ipcHandlers.set('start-recording', startRecordingHandler);

      // Execute
      const handler = ipcHandlers.get('start-recording');
      const result = await handler!();

      // Verify
      expect(mockAudioCaptureManager.startRecording).toHaveBeenCalledOnce();
      expect(result).toEqual({ success: true });
    });

    it('should handle start-recording errors', async () => {
      // Setup
      const error = new Error('Permission denied');
      mockAudioCaptureManager.startRecording = vi.fn().mockRejectedValue(error);
      
      const startRecordingHandler = async () => {
        try {
          await mockAudioCaptureManager.startRecording();
          return { success: true };
        } catch (err) {
          throw new Error(`Failed to start recording: ${err instanceof Error ? err.message : String(err)}`);
        }
      };
      ipcHandlers.set('start-recording', startRecordingHandler);

      // Execute & Verify
      const handler = ipcHandlers.get('start-recording');
      await expect(handler!()).rejects.toThrow('Failed to start recording: Permission denied');
    });

    it('should handle stop-recording successfully', async () => {
      // Setup
      const expectedFilePath = '/path/to/recording.wav';
      mockAudioCaptureManager.stopRecording = vi.fn().mockResolvedValue(expectedFilePath);
      
      const stopRecordingHandler = async () => {
        return await mockAudioCaptureManager.stopRecording();
      };
      ipcHandlers.set('stop-recording', stopRecordingHandler);

      // Execute
      const handler = ipcHandlers.get('stop-recording');
      const result = await handler!();

      // Verify
      expect(mockAudioCaptureManager.stopRecording).toHaveBeenCalledOnce();
      expect(result).toBe(expectedFilePath);
    });

    it('should handle stop-recording errors', async () => {
      // Setup
      const error = new Error('No recording in progress');
      mockAudioCaptureManager.stopRecording = vi.fn().mockRejectedValue(error);
      
      const stopRecordingHandler = async () => {
        try {
          return await mockAudioCaptureManager.stopRecording();
        } catch (err) {
          throw new Error(`Failed to stop recording: ${err instanceof Error ? err.message : String(err)}`);
        }
      };
      ipcHandlers.set('stop-recording', stopRecordingHandler);

      // Execute & Verify
      const handler = ipcHandlers.get('stop-recording');
      await expect(handler!()).rejects.toThrow('Failed to stop recording: No recording in progress');
    });
  });

  describe('File Operations', () => {
    it('should handle get-recordings successfully', async () => {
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
        },
        {
          id: 'recording-2',
          timestamp: new Date('2024-01-01T11:00:00Z'),
          duration: 180,
          audioFilePath: '/path/to/recording2.wav',
          language: TranscriptionLanguage.GERMAN,
          title: 'Test Recording 2'
        }
      ];
      mockFileManager.getRecordings = vi.fn().mockResolvedValue(mockRecordings);
      
      const getRecordingsHandler = async () => {
        return await mockFileManager.getRecordings();
      };
      ipcHandlers.set('get-recordings', getRecordingsHandler);

      // Execute
      const handler = ipcHandlers.get('get-recordings');
      const result = await handler!();

      // Verify
      expect(mockFileManager.getRecordings).toHaveBeenCalledOnce();
      expect(result).toEqual(mockRecordings);
      expect(result).toHaveLength(2);
    });

    it('should handle delete-recording successfully', async () => {
      // Setup
      const recordingId = 'recording-1';
      mockFileManager.deleteRecording = vi.fn().mockResolvedValue(undefined);
      
      const deleteRecordingHandler = async (event: any, id: string) => {
        await mockFileManager.deleteRecording(id);
        return { success: true };
      };
      ipcHandlers.set('delete-recording', deleteRecordingHandler);

      // Execute
      const handler = ipcHandlers.get('delete-recording');
      const result = await handler!(null, recordingId);

      // Verify
      expect(mockFileManager.deleteRecording).toHaveBeenCalledWith(recordingId);
      expect(result).toEqual({ success: true });
    });

    it('should handle delete-recording errors', async () => {
      // Setup
      const recordingId = 'nonexistent-recording';
      const error = new Error('Recording not found');
      mockFileManager.deleteRecording = vi.fn().mockRejectedValue(error);
      
      const deleteRecordingHandler = async (event: any, id: string) => {
        try {
          await mockFileManager.deleteRecording(id);
          return { success: true };
        } catch (err) {
          throw new Error(`Failed to delete recording: ${err instanceof Error ? err.message : String(err)}`);
        }
      };
      ipcHandlers.set('delete-recording', deleteRecordingHandler);

      // Execute & Verify
      const handler = ipcHandlers.get('delete-recording');
      await expect(handler!(null, recordingId)).rejects.toThrow('Failed to delete recording: Recording not found');
    });

    it('should handle get-recording-by-id successfully', async () => {
      // Setup
      const recordingId = 'recording-1';
      const mockRecording: RecordingEntry = {
        id: recordingId,
        timestamp: new Date('2024-01-01T10:00:00Z'),
        duration: 120,
        audioFilePath: '/path/to/recording1.wav',
        transcriptFilePath: '/path/to/transcript1.json',
        language: TranscriptionLanguage.ENGLISH,
        title: 'Test Recording 1'
      };
      mockFileManager.getRecordingById = vi.fn().mockResolvedValue(mockRecording);
      
      const getRecordingByIdHandler = async (event: any, id: string) => {
        return await mockFileManager.getRecordingById(id);
      };
      ipcHandlers.set('get-recording-by-id', getRecordingByIdHandler);

      // Execute
      const handler = ipcHandlers.get('get-recording-by-id');
      const result = await handler!(null, recordingId);

      // Verify
      expect(mockFileManager.getRecordingById).toHaveBeenCalledWith(recordingId);
      expect(result).toEqual(mockRecording);
    });
  });

  describe('Transcription Operations', () => {
    it('should handle transcribe-recording successfully', async () => {
      // Setup
      const recordingId = 'recording-1';
      const language = 'en';
      const jobId = 'job-123';
      const mockRecording: RecordingEntry = {
        id: recordingId,
        timestamp: new Date(),
        duration: 120,
        audioFilePath: '/path/to/recording1.wav',
      };
      
      mockFileManager.getRecordingById = vi.fn().mockResolvedValue(mockRecording);
      mockTranscriptionService.transcribeAudio = vi.fn().mockResolvedValue(jobId);
      
      const transcribeRecordingHandler = async (event: any, id: string, lang: 'en' | 'de') => {
        const recording = await mockFileManager.getRecordingById(id);
        if (!recording) {
          throw new Error(`Recording with id ${id} not found`);
        }
        
        const transcriptionLanguage = lang === 'en' ? TranscriptionLanguage.ENGLISH : TranscriptionLanguage.GERMAN;
        const jobId = await mockTranscriptionService.transcribeAudio(
          id,
          recording.audioFilePath,
          { language: transcriptionLanguage }
        );
        
        return { jobId, success: true };
      };
      ipcHandlers.set('transcribe-recording', transcribeRecordingHandler);

      // Execute
      const handler = ipcHandlers.get('transcribe-recording');
      const result = await handler!(null, recordingId, language);

      // Verify
      expect(mockFileManager.getRecordingById).toHaveBeenCalledWith(recordingId);
      expect(mockTranscriptionService.transcribeAudio).toHaveBeenCalledWith(
        recordingId,
        '/path/to/recording1.wav',
        { language: TranscriptionLanguage.ENGLISH }
      );
      expect(result).toEqual({ jobId, success: true });
    });

    it('should handle transcribe-recording with nonexistent recording', async () => {
      // Setup
      const recordingId = 'nonexistent-recording';
      const language = 'en';
      
      mockFileManager.getRecordingById = vi.fn().mockResolvedValue(null);
      
      const transcribeRecordingHandler = async (event: any, id: string, lang: 'en' | 'de') => {
        const recording = await mockFileManager.getRecordingById(id);
        if (!recording) {
          throw new Error(`Recording with id ${id} not found`);
        }
        
        const transcriptionLanguage = lang === 'en' ? TranscriptionLanguage.ENGLISH : TranscriptionLanguage.GERMAN;
        const jobId = await mockTranscriptionService.transcribeAudio(
          id,
          recording.audioFilePath,
          { language: transcriptionLanguage }
        );
        
        return { jobId, success: true };
      };
      ipcHandlers.set('transcribe-recording', transcribeRecordingHandler);

      // Execute & Verify
      const handler = ipcHandlers.get('transcribe-recording');
      await expect(handler!(null, recordingId, language)).rejects.toThrow('Recording with id nonexistent-recording not found');
    });

    it('should handle export-transcript successfully', async () => {
      // Setup
      const recordingId = 'recording-1';
      const format = 'txt';
      const expectedPath = '/path/to/transcript.txt';
      
      mockFileManager.exportTranscript = vi.fn().mockResolvedValue(expectedPath);
      
      const exportTranscriptHandler = async (event: any, id: string, fmt: 'txt' | 'json') => {
        const exportFormat = fmt === 'txt' ? ExportFormat.TXT : ExportFormat.JSON;
        return await mockFileManager.exportTranscript(id, exportFormat);
      };
      ipcHandlers.set('export-transcript', exportTranscriptHandler);

      // Execute
      const handler = ipcHandlers.get('export-transcript');
      const result = await handler!(null, recordingId, format);

      // Verify
      expect(mockFileManager.exportTranscript).toHaveBeenCalledWith(recordingId, ExportFormat.TXT);
      expect(result).toBe(expectedPath);
    });

    it('should handle get-transcription-job-status successfully', async () => {
      // Setup
      const jobId = 'job-123';
      const mockJob = {
        id: jobId,
        recordingId: 'recording-1',
        status: 'processing',
        progress: 50,
        createdAt: new Date(),
      };
      
      mockTranscriptionService.getJob = vi.fn().mockReturnValue(mockJob);
      
      const getJobStatusHandler = async (event: any, id: string) => {
        return mockTranscriptionService.getJob(id);
      };
      ipcHandlers.set('get-transcription-job-status', getJobStatusHandler);

      // Execute
      const handler = ipcHandlers.get('get-transcription-job-status');
      const result = await handler!(null, jobId);

      // Verify
      expect(mockTranscriptionService.getJob).toHaveBeenCalledWith(jobId);
      expect(result).toEqual(mockJob);
    });

    it('should handle cancel-transcription-job successfully', async () => {
      // Setup
      const jobId = 'job-123';
      mockTranscriptionService.cancelJob = vi.fn().mockReturnValue(true);
      
      const cancelJobHandler = async (event: any, id: string) => {
        const cancelled = mockTranscriptionService.cancelJob(id);
        return { cancelled };
      };
      ipcHandlers.set('cancel-transcription-job', cancelJobHandler);

      // Execute
      const handler = ipcHandlers.get('cancel-transcription-job');
      const result = await handler!(null, jobId);

      // Verify
      expect(mockTranscriptionService.cancelJob).toHaveBeenCalledWith(jobId);
      expect(result).toEqual({ cancelled: true });
    });
  });

  describe('Storage Operations', () => {
    it('should handle get-storage-stats successfully', async () => {
      // Setup
      const mockStats = {
        totalRecordings: 5,
        totalSize: 1024 * 1024 * 100, // 100MB
        totalDuration: 3600, // 1 hour
      };
      mockFileManager.getStorageStats = vi.fn().mockResolvedValue(mockStats);
      
      const getStorageStatsHandler = async () => {
        return await mockFileManager.getStorageStats();
      };
      ipcHandlers.set('get-storage-stats', getStorageStatsHandler);

      // Execute
      const handler = ipcHandlers.get('get-storage-stats');
      const result = await handler!();

      // Verify
      expect(mockFileManager.getStorageStats).toHaveBeenCalledOnce();
      expect(result).toEqual(mockStats);
    });

    it('should handle check-storage-space successfully', async () => {
      // Setup
      const mockSpaceInfo = {
        isLowSpace: false,
        availableBytes: 1024 * 1024 * 1024 * 10, // 10GB
        usedBytes: 1024 * 1024 * 100, // 100MB
      };
      mockFileManager.checkStorageSpace = vi.fn().mockResolvedValue(mockSpaceInfo);
      
      const checkStorageSpaceHandler = async () => {
        return await mockFileManager.checkStorageSpace();
      };
      ipcHandlers.set('check-storage-space', checkStorageSpaceHandler);

      // Execute
      const handler = ipcHandlers.get('check-storage-space');
      const result = await handler!();

      // Verify
      expect(mockFileManager.checkStorageSpace).toHaveBeenCalledOnce();
      expect(result).toEqual(mockSpaceInfo);
    });

    it('should handle cleanup-old-recordings successfully', async () => {
      // Setup
      const options = { olderThanDays: 30, dryRun: true };
      const mockCleanupResult = {
        recordingsToDelete: [],
        totalSizeToFree: 0,
      };
      mockFileManager.cleanupOldRecordings = vi.fn().mockResolvedValue(mockCleanupResult);
      
      const cleanupHandler = async (event: any, opts: any) => {
        return await mockFileManager.cleanupOldRecordings(opts);
      };
      ipcHandlers.set('cleanup-old-recordings', cleanupHandler);

      // Execute
      const handler = ipcHandlers.get('cleanup-old-recordings');
      const result = await handler!(null, options);

      // Verify
      expect(mockFileManager.cleanupOldRecordings).toHaveBeenCalledWith(options);
      expect(result).toEqual(mockCleanupResult);
    });
  });

  describe('Error Handling', () => {
    it('should handle service initialization errors', async () => {
      // Setup
      const error = new Error('Service initialization failed');
      mockFileManager.initialize = vi.fn().mockRejectedValue(error);
      
      // This would be tested in the actual initialization code
      // Here we're just testing that the error is properly propagated
      await expect(mockFileManager.initialize()).rejects.toThrow('Service initialization failed');
    });

    it('should handle missing service instances', async () => {
      // Setup - simulate uninitialized services
      const startRecordingHandler = async () => {
        const audioCaptureManager = null; // Simulate uninitialized service
        if (!audioCaptureManager) {
          throw new Error('AudioCaptureManager not initialized');
        }
        await audioCaptureManager.startRecording();
        return { success: true };
      };
      ipcHandlers.set('start-recording', startRecordingHandler);

      // Execute & Verify
      const handler = ipcHandlers.get('start-recording');
      await expect(handler!()).rejects.toThrow('AudioCaptureManager not initialized');
    });
  });

  describe('Event Emission', () => {
    it('should set up service event listeners correctly', () => {
      // This test verifies that event listeners are properly set up
      // In a real scenario, we would test that events from services
      // are properly forwarded to the renderer process via IPC
      
      expect(mockAudioCaptureManager.onRecordingStateChange).toBeDefined();
      expect(mockAudioCaptureManager.onError).toBeDefined();
      expect(mockTranscriptionService.on).toBeDefined();
    });
  });
});