// Integration tests for end-to-end recording and transcription workflow
// Tests the complete flow from recording completion to automatic transcription

import { describe, it, expect, beforeEach, afterEach, vi, Mock } from 'vitest';
import { EventEmitter } from 'events';
import { AutomaticTranscriptionWorkflow } from '../services/AutomaticTranscriptionWorkflow';
import { TranscriptionService } from '../services/TranscriptionService';
import { FileManager } from '../services/FileManager';
import { AudioCaptureManagerImpl } from '../services/AudioCaptureManager';
import { RecordingController, createRecordingController } from '../services/RecordingController';
import { TranscriptionLanguage, RecordingState, TranscriptionResult } from '../types/interfaces';

// Mock dependencies
vi.mock('../services/TranscriptionService');
vi.mock('../services/FileManager');
vi.mock('../services/AudioCaptureManager');

describe('Recording and Transcription Workflow Integration', () => {
  let recordingController: RecordingController;
  let autoTranscriptionWorkflow: AutomaticTranscriptionWorkflow;
  let mockAudioCaptureManager: AudioCaptureManagerImpl;
  let mockTranscriptionService: TranscriptionService;
  let mockFileManager: FileManager;

  beforeEach(async () => {
    // Create mock audio capture manager
    mockAudioCaptureManager = new EventEmitter() as any;
    mockAudioCaptureManager.startRecording = vi.fn().mockResolvedValue(undefined);
    mockAudioCaptureManager.stopRecording = vi.fn().mockResolvedValue('/path/to/recording.wav');
    mockAudioCaptureManager.isRecording = vi.fn().mockReturnValue(false);
    mockAudioCaptureManager.getCurrentDuration = vi.fn().mockReturnValue(0);
    mockAudioCaptureManager.onRecordingStateChange = vi.fn();
    mockAudioCaptureManager.dispose = vi.fn();

    // Create mock transcription service
    mockTranscriptionService = new EventEmitter() as any;
    mockTranscriptionService.transcribeAudio = vi.fn();
    mockTranscriptionService.cancelJob = vi.fn();
    mockTranscriptionService.getJob = vi.fn();
    mockTranscriptionService.dispose = vi.fn();

    // Create mock file manager
    mockFileManager = {
      getRecordingById: vi.fn(),
      saveTranscript: vi.fn(),
      saveRecording: vi.fn(),
    } as any;

    // Create recording controller
    recordingController = createRecordingController(mockAudioCaptureManager);

    // Create automatic transcription workflow
    autoTranscriptionWorkflow = new AutomaticTranscriptionWorkflow(
      mockTranscriptionService,
      mockFileManager,
      {
        enabled: true,
        defaultLanguage: TranscriptionLanguage.ENGLISH,
        autoRetryOnFailure: true,
        maxRetries: 3,
        retryDelay: 100,
        queueProcessingDelay: 50,
      }
    );

    await autoTranscriptionWorkflow.initialize();
  });

  afterEach(() => {
    recordingController.dispose();
    autoTranscriptionWorkflow.dispose();
    vi.clearAllMocks();
  });

  describe('Complete Recording to Transcription Flow', () => {
    it('should complete full workflow from recording start to transcription completion', async () => {
      // Setup mocks
      const recordingPath = '/path/to/recording.wav';
      const recordingId = 'test-recording-123';
      const transcriptionJobId = 'transcription-job-456';
      const transcriptionResult: TranscriptionResult = {
        text: 'This is a test transcription',
        confidence: 0.95,
        language: 'en',
        segments: [
          {
            start: 0,
            end: 5,
            text: 'This is a test transcription',
            confidence: 0.95
          }
        ]
      };

      mockAudioCaptureManager.stopRecording = vi.fn().mockResolvedValue(recordingPath);
      mockTranscriptionService.transcribeAudio = vi.fn().mockResolvedValue(transcriptionJobId);
      mockFileManager.getRecordingById = vi.fn().mockResolvedValue({
        id: recordingId,
        audioFilePath: recordingPath,
        timestamp: new Date(),
        duration: 5
      });
      mockFileManager.saveTranscript = vi.fn().mockResolvedValue('/path/to/transcript.json');

      // Track workflow events
      const workflowEvents: string[] = [];
      const eventData: any[] = [];

      autoTranscriptionWorkflow.on('jobQueued', (data) => {
        workflowEvents.push('jobQueued');
        eventData.push(data);
      });

      autoTranscriptionWorkflow.on('jobStarted', (data) => {
        workflowEvents.push('jobStarted');
        eventData.push(data);
      });

      autoTranscriptionWorkflow.on('jobCompleted', (data) => {
        workflowEvents.push('jobCompleted');
        eventData.push(data);
      });

      // Step 1: Start recording
      await recordingController.startRecording();
      expect(recordingController.isRecording()).toBe(true);

      // Simulate recording state change
      mockAudioCaptureManager.isRecording = vi.fn().mockReturnValue(true);

      // Step 2: Stop recording and trigger automatic transcription
      const resultPath = await recordingController.stopRecording();
      expect(resultPath).toBe(recordingPath);

      // Step 3: Trigger automatic transcription (simulating what happens in main process)
      const autoJobId = await autoTranscriptionWorkflow.triggerAutoTranscription(
        recordingId,
        recordingPath,
        TranscriptionLanguage.ENGLISH,
        1
      );

      expect(autoJobId).toMatch(/^auto_test-recording-123_\d+$/);
      expect(workflowEvents).toContain('jobQueued');

      // Step 4: Simulate transcription service processing
      // Wait for queue processing to start the job
      await new Promise(resolve => setTimeout(resolve, 100));

      expect(mockTranscriptionService.transcribeAudio).toHaveBeenCalledWith(
        recordingId,
        recordingPath,
        expect.objectContaining({
          language: TranscriptionLanguage.ENGLISH,
          maxRetries: 1,
          confidenceThreshold: 0.5,
          enableMixedLanguageDetection: true
        })
      );

      // Step 5: Simulate transcription completion
      mockTranscriptionService.emit('jobCompleted', 
        { id: transcriptionJobId, recordingId }, 
        {
          recordingId,
          language: 'en',
          fullText: transcriptionResult.text,
          segments: transcriptionResult.segments,
          confidence: transcriptionResult.confidence,
          processingTime: 1000,
          createdAt: new Date().toISOString()
        }
      );

      // Wait for event processing
      await new Promise(resolve => setTimeout(resolve, 50));

      // Verify workflow completion
      expect(workflowEvents).toContain('jobCompleted');
      expect(mockFileManager.saveTranscript).toHaveBeenCalled();

      // Verify final state
      const status = autoTranscriptionWorkflow.getAutoTranscriptionStatus(recordingId);
      expect(status).toBeNull(); // Should be null as job is completed and removed from tracking
    });

    it('should handle recording failure gracefully', async () => {
      const recordingError = new Error('Recording device not available');
      mockAudioCaptureManager.startRecording = vi.fn().mockRejectedValue(recordingError);

      // Attempt to start recording
      await expect(recordingController.startRecording()).rejects.toThrow(recordingError.message);

      // Verify recording state
      expect(recordingController.getRecordingState()).toBe(RecordingState.ERROR);
      expect(recordingController.isRecording()).toBe(false);

      // Verify no automatic transcription is triggered
      const stats = autoTranscriptionWorkflow.getQueueStats();
      expect(stats.queuedJobs).toBe(0);
      expect(stats.activeJobs).toBe(0);
    });

    it('should handle transcription failure with retry', async () => {
      const recordingPath = '/path/to/recording.wav';
      const recordingId = 'test-recording-retry';
      const transcriptionError = new Error('Transcription model not available');

      mockAudioCaptureManager.stopRecording = vi.fn().mockResolvedValue(recordingPath);
      mockTranscriptionService.transcribeAudio = vi.fn()
        .mockRejectedValueOnce(transcriptionError)
        .mockResolvedValueOnce('retry-job-123');
      mockFileManager.getRecordingById = vi.fn().mockResolvedValue({
        id: recordingId,
        audioFilePath: recordingPath,
        timestamp: new Date(),
        duration: 5
      });

      // Track retry events
      const retryEvents: any[] = [];
      autoTranscriptionWorkflow.on('jobRetry', (data) => {
        retryEvents.push(data);
      });

      // Complete recording and trigger transcription
      await recordingController.startRecording();
      await recordingController.stopRecording();

      const autoJobId = await autoTranscriptionWorkflow.triggerAutoTranscription(
        recordingId,
        recordingPath
      );

      // Wait for initial failure and retry
      await new Promise(resolve => setTimeout(resolve, 300));

      // Verify retry was attempted
      expect(retryEvents).toHaveLength(1);
      expect(retryEvents[0].recordingId).toBe(recordingId);
      expect(retryEvents[0].error).toBe(transcriptionError.message);

      // Verify transcription service was called twice (initial + retry)
      expect(mockTranscriptionService.transcribeAudio).toHaveBeenCalledTimes(2);
    });

    it('should handle multiple concurrent recordings and transcriptions', async () => {
      const recordings = [
        { id: 'recording-1', path: '/path/to/recording1.wav' },
        { id: 'recording-2', path: '/path/to/recording2.wav' },
        { id: 'recording-3', path: '/path/to/recording3.wav' },
      ];

      // Setup mocks for multiple recordings
      mockTranscriptionService.transcribeAudio = vi.fn()
        .mockResolvedValueOnce('job-1')
        .mockResolvedValueOnce('job-2')
        .mockResolvedValueOnce('job-3');

      mockFileManager.getRecordingById = vi.fn().mockImplementation((id) => 
        Promise.resolve({
          id,
          audioFilePath: recordings.find(r => r.id === id)?.path,
          timestamp: new Date(),
          duration: 5
        })
      );

      // Track completion events
      const completedRecordings: string[] = [];
      autoTranscriptionWorkflow.on('jobCompleted', (data) => {
        completedRecordings.push(data.recordingId);
      });

      // Trigger multiple transcriptions
      const jobIds: string[] = [];
      for (const recording of recordings) {
        const jobId = await autoTranscriptionWorkflow.triggerAutoTranscription(
          recording.id,
          recording.path,
          TranscriptionLanguage.ENGLISH,
          Math.random() * 10 // Random priority
        );
        jobIds.push(jobId);
      }

      // Wait for processing
      await new Promise(resolve => setTimeout(resolve, 200));

      // Verify all jobs were queued
      expect(jobIds).toHaveLength(3);
      expect(mockTranscriptionService.transcribeAudio).toHaveBeenCalledTimes(3);

      // Simulate completion of all jobs
      for (let i = 0; i < recordings.length; i++) {
        mockTranscriptionService.emit('jobCompleted', 
          { id: `job-${i + 1}`, recordingId: recordings[i].id },
          {
            recordingId: recordings[i].id,
            language: 'en',
            fullText: `Transcription for ${recordings[i].id}`,
            segments: [],
            confidence: 0.9,
            processingTime: 1000,
            createdAt: new Date().toISOString()
          }
        );
      }

      // Wait for all completions
      await new Promise(resolve => setTimeout(resolve, 100));

      // Verify all recordings were processed
      expect(completedRecordings).toHaveLength(3);
      expect(completedRecordings).toContain('recording-1');
      expect(completedRecordings).toContain('recording-2');
      expect(completedRecordings).toContain('recording-3');
    });

    it('should handle workflow configuration changes during processing', async () => {
      const recordingId = 'test-recording-config';
      const recordingPath = '/path/to/recording.wav';

      mockTranscriptionService.transcribeAudio = vi.fn().mockResolvedValue('job-123');
      mockFileManager.getRecordingById = vi.fn().mockResolvedValue({
        id: recordingId,
        audioFilePath: recordingPath,
        timestamp: new Date(),
        duration: 5
      });

      // Queue a job
      const autoJobId = await autoTranscriptionWorkflow.triggerAutoTranscription(
        recordingId,
        recordingPath
      );

      // Verify job is queued
      let stats = autoTranscriptionWorkflow.getQueueStats();
      expect(stats.queuedJobs).toBe(1);

      // Track cancellation events
      const cancelledJobs: string[] = [];
      autoTranscriptionWorkflow.on('jobCancelled', (data) => {
        cancelledJobs.push(data.recordingId);
      });

      // Disable workflow (should cancel pending jobs)
      autoTranscriptionWorkflow.updateConfig({ enabled: false });

      // Verify job was cancelled
      expect(cancelledJobs).toContain(recordingId);
      stats = autoTranscriptionWorkflow.getQueueStats();
      expect(stats.queuedJobs).toBe(0);

      // Re-enable workflow
      autoTranscriptionWorkflow.updateConfig({ enabled: true });

      // Verify new jobs can be queued
      const newJobId = await autoTranscriptionWorkflow.triggerAutoTranscription(
        'new-recording',
        '/path/to/new.wav'
      );
      expect(newJobId).toBeDefined();
    });

    it('should handle language switching during transcription', async () => {
      const recordingId = 'multilingual-recording';
      const recordingPath = '/path/to/multilingual.wav';
      const transcriptionJobId = 'multilingual-job';

      mockTranscriptionService.transcribeAudio = vi.fn().mockResolvedValue(transcriptionJobId);
      mockFileManager.getRecordingById = vi.fn().mockResolvedValue({
        id: recordingId,
        audioFilePath: recordingPath,
        timestamp: new Date(),
        duration: 10
      });

      // Start with English
      const autoJobId = await autoTranscriptionWorkflow.triggerAutoTranscription(
        recordingId,
        recordingPath,
        TranscriptionLanguage.ENGLISH
      );

      // Wait for processing to start
      await new Promise(resolve => setTimeout(resolve, 100));

      // Verify English transcription was requested
      expect(mockTranscriptionService.transcribeAudio).toHaveBeenCalledWith(
        recordingId,
        recordingPath,
        expect.objectContaining({
          language: TranscriptionLanguage.ENGLISH
        })
      );

      // Cancel current job and retry with German
      autoTranscriptionWorkflow.cancelAutoTranscription(recordingId);

      const germanJobId = await autoTranscriptionWorkflow.triggerAutoTranscription(
        recordingId + '-de',
        recordingPath,
        TranscriptionLanguage.GERMAN
      );

      // Wait for processing
      await new Promise(resolve => setTimeout(resolve, 100));

      // Verify German transcription was requested
      expect(mockTranscriptionService.transcribeAudio).toHaveBeenCalledWith(
        recordingId + '-de',
        recordingPath,
        expect.objectContaining({
          language: TranscriptionLanguage.GERMAN
        })
      );
    });

    it('should handle storage and cleanup during workflow', async () => {
      const recordingId = 'storage-test-recording';
      const recordingPath = '/path/to/storage-test.wav';
      const transcriptPath = '/path/to/transcript.json';

      mockTranscriptionService.transcribeAudio = vi.fn().mockResolvedValue('storage-job');
      mockFileManager.getRecordingById = vi.fn().mockResolvedValue({
        id: recordingId,
        audioFilePath: recordingPath,
        timestamp: new Date(),
        duration: 5
      });
      mockFileManager.saveTranscript = vi.fn().mockResolvedValue(transcriptPath);

      // Track transcript save events
      const transcriptSaves: any[] = [];
      autoTranscriptionWorkflow.on('jobCompleted', (data) => {
        transcriptSaves.push(data);
      });

      // Complete workflow
      await autoTranscriptionWorkflow.triggerAutoTranscription(recordingId, recordingPath);

      // Wait for processing
      await new Promise(resolve => setTimeout(resolve, 100));

      // Simulate transcription completion
      mockTranscriptionService.emit('jobCompleted', 
        { id: 'storage-job', recordingId },
        {
          recordingId,
          language: 'en',
          fullText: 'Storage test transcription',
          segments: [],
          confidence: 0.9,
          processingTime: 1000,
          createdAt: new Date().toISOString()
        }
      );

      // Wait for completion
      await new Promise(resolve => setTimeout(resolve, 50));

      // Verify transcript was saved
      expect(mockFileManager.saveTranscript).toHaveBeenCalled();
      expect(transcriptSaves).toHaveLength(1);
      expect(transcriptSaves[0].recordingId).toBe(recordingId);
    });
  });

  describe('Error Recovery and Edge Cases', () => {
    it('should recover from service initialization failures', async () => {
      // Simulate service failure during workflow initialization
      const failingWorkflow = new AutomaticTranscriptionWorkflow(
        mockTranscriptionService,
        mockFileManager,
        { enabled: false } // Start disabled
      );

      await failingWorkflow.initialize();

      // Verify workflow is disabled
      expect(failingWorkflow.isEnabled()).toBe(false);

      // Enable and verify it works
      failingWorkflow.updateConfig({ enabled: true });
      expect(failingWorkflow.isEnabled()).toBe(true);

      // Clean up
      failingWorkflow.dispose();
    });

    it('should handle missing recording files gracefully', async () => {
      const recordingId = 'missing-file-recording';
      const recordingPath = '/path/to/nonexistent.wav';

      mockFileManager.getRecordingById = vi.fn().mockResolvedValue(null);

      // Track failure events
      const failures: any[] = [];
      autoTranscriptionWorkflow.on('jobFailed', (data) => {
        failures.push(data);
      });

      // Attempt to transcribe non-existent recording
      await expect(
        autoTranscriptionWorkflow.triggerAutoTranscription(recordingId, recordingPath)
      ).rejects.toThrow(`Recording ${recordingId} not found`);
    });

    it('should handle concurrent disposal during processing', async () => {
      const recordingId = 'disposal-test';
      const recordingPath = '/path/to/disposal-test.wav';

      mockTranscriptionService.transcribeAudio = vi.fn().mockImplementation(() => 
        new Promise(resolve => setTimeout(() => resolve('disposal-job'), 200))
      );
      mockFileManager.getRecordingById = vi.fn().mockResolvedValue({
        id: recordingId,
        audioFilePath: recordingPath,
        timestamp: new Date(),
        duration: 5
      });

      // Start transcription
      await autoTranscriptionWorkflow.triggerAutoTranscription(recordingId, recordingPath);

      // Dispose while processing
      autoTranscriptionWorkflow.dispose();

      // Verify clean disposal
      const stats = autoTranscriptionWorkflow.getQueueStats();
      expect(stats.queuedJobs).toBe(0);
      expect(stats.isProcessing).toBe(false);
    });
  });
});