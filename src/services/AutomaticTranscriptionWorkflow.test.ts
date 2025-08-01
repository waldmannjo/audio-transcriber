// AutomaticTranscriptionWorkflow service tests
// Tests for automatic transcription workflow functionality

import { describe, it, expect, beforeEach, afterEach, vi, Mock } from 'vitest';
import { EventEmitter } from 'events';
import { AutomaticTranscriptionWorkflow, AutoTranscriptionConfig } from './AutomaticTranscriptionWorkflow';
import { TranscriptionService } from './TranscriptionService';
import { FileManager } from './FileManager';
import { TranscriptionLanguage } from '../types/interfaces';

// Mock dependencies
vi.mock('./TranscriptionService');
vi.mock('./FileManager');

describe('AutomaticTranscriptionWorkflow', () => {
  let workflow: AutomaticTranscriptionWorkflow;
  let mockTranscriptionService: TranscriptionService;
  let mockFileManager: FileManager;
  let mockConfig: AutoTranscriptionConfig;

  beforeEach(() => {
    // Create mock instances
    mockTranscriptionService = new EventEmitter() as any;
    mockTranscriptionService.transcribeAudio = vi.fn();
    mockTranscriptionService.cancelJob = vi.fn();
    mockTranscriptionService.getJob = vi.fn();

    mockFileManager = {
      getRecordingById: vi.fn(),
      saveTranscript: vi.fn(),
    } as any;

    mockConfig = {
      enabled: true,
      defaultLanguage: TranscriptionLanguage.ENGLISH,
      autoRetryOnFailure: true,
      maxRetries: 3,
      retryDelay: 100, // Reduced for testing
      queueProcessingDelay: 50, // Reduced for testing
    };

    workflow = new AutomaticTranscriptionWorkflow(
      mockTranscriptionService,
      mockFileManager,
      mockConfig
    );
  });

  afterEach(() => {
    workflow.dispose();
    vi.clearAllMocks();
  });

  describe('Initialization', () => {
    it('should initialize successfully', async () => {
      const initSpy = vi.fn();
      workflow.on('initialized', initSpy);

      await workflow.initialize();

      expect(initSpy).toHaveBeenCalledOnce();
    });

    it('should start queue processing on initialization', async () => {
      const processingSpy = vi.fn();
      workflow.on('processingStarted', processingSpy);

      await workflow.initialize();

      expect(processingSpy).toHaveBeenCalledOnce();
    });
  });

  describe('Trigger Auto Transcription', () => {
    beforeEach(async () => {
      await workflow.initialize();
    });

    it('should trigger auto transcription successfully', async () => {
      const recordingId = 'test-recording-1';
      const recordingPath = '/path/to/recording.wav';
      const mockJobId = 'transcription-job-123';

      mockTranscriptionService.transcribeAudio = vi.fn().mockResolvedValue(mockJobId);
      mockFileManager.getRecordingById = vi.fn().mockResolvedValue({
        id: recordingId,
        audioFilePath: recordingPath,
      });

      const queuedSpy = vi.fn();
      workflow.on('jobQueued', queuedSpy);

      const jobId = await workflow.triggerAutoTranscription(
        recordingId,
        recordingPath,
        TranscriptionLanguage.ENGLISH,
        1
      );

      expect(jobId).toMatch(/^auto_test-recording-1_\d+$/);
      expect(queuedSpy).toHaveBeenCalledWith({
        recordingId,
        jobId,
        progress: 0,
        stage: 'queued'
      });
    });

    it('should throw error when workflow is disabled', async () => {
      workflow.updateConfig({ enabled: false });

      await expect(
        workflow.triggerAutoTranscription('test-recording', '/path/to/recording.wav')
      ).rejects.toThrow('Automatic transcription is disabled');
    });

    it('should throw error for duplicate recording transcription', async () => {
      const recordingId = 'test-recording-1';
      const recordingPath = '/path/to/recording.wav';

      mockTranscriptionService.transcribeAudio = vi.fn().mockResolvedValue('job-123');
      mockFileManager.getRecordingById = vi.fn().mockResolvedValue({
        id: recordingId,
        audioFilePath: recordingPath,
      });

      // First transcription
      await workflow.triggerAutoTranscription(recordingId, recordingPath);

      // Second transcription should fail
      await expect(
        workflow.triggerAutoTranscription(recordingId, recordingPath)
      ).rejects.toThrow(`Recording ${recordingId} is already queued for transcription`);
    });

    it('should handle priority ordering in queue', async () => {
      const recordings = [
        { id: 'low-priority', path: '/path/1.wav', priority: 0 },
        { id: 'high-priority', path: '/path/2.wav', priority: 10 },
        { id: 'medium-priority', path: '/path/3.wav', priority: 5 },
      ];

      mockTranscriptionService.transcribeAudio = vi.fn().mockResolvedValue('job-123');
      mockFileManager.getRecordingById = vi.fn().mockImplementation((id) => 
        Promise.resolve({ id, audioFilePath: recordings.find(r => r.id === id)?.path })
      );

      // Add recordings in random order
      for (const recording of recordings) {
        await workflow.triggerAutoTranscription(
          recording.id,
          recording.path,
          TranscriptionLanguage.ENGLISH,
          recording.priority
        );
      }

      const pendingJobs = workflow.getPendingJobs();
      
      // Should be ordered by priority (highest first)
      expect(pendingJobs[0].recordingId).toBe('high-priority');
      expect(pendingJobs[1].recordingId).toBe('medium-priority');
      expect(pendingJobs[2].recordingId).toBe('low-priority');
    });
  });

  describe('Cancel Auto Transcription', () => {
    beforeEach(async () => {
      await workflow.initialize();
    });

    it('should cancel queued transcription job', async () => {
      const recordingId = 'test-recording-1';
      const recordingPath = '/path/to/recording.wav';

      mockTranscriptionService.transcribeAudio = vi.fn().mockResolvedValue('job-123');
      mockFileManager.getRecordingById = vi.fn().mockResolvedValue({
        id: recordingId,
        audioFilePath: recordingPath,
      });

      const cancelledSpy = vi.fn();
      workflow.on('jobCancelled', cancelledSpy);

      // Queue a job
      await workflow.triggerAutoTranscription(recordingId, recordingPath);

      // Cancel it
      const cancelled = workflow.cancelAutoTranscription(recordingId);

      expect(cancelled).toBe(true);
      expect(cancelledSpy).toHaveBeenCalledWith({
        recordingId,
        jobId: expect.stringMatching(/^auto_test-recording-1_\d+$/),
        progress: 0,
        stage: 'failed',
        error: 'Cancelled by user'
      });
    });

    it('should cancel active transcription job', async () => {
      const recordingId = 'test-recording-1';
      const activeJobId = 'active-job-123';

      mockTranscriptionService.cancelJob = vi.fn().mockReturnValue(true);

      // Simulate active job
      (workflow as any).activeJobs.set(recordingId, activeJobId);

      const cancelledSpy = vi.fn();
      workflow.on('jobCancelled', cancelledSpy);

      const cancelled = workflow.cancelAutoTranscription(recordingId);

      expect(cancelled).toBe(true);
      expect(mockTranscriptionService.cancelJob).toHaveBeenCalledWith(activeJobId);
      expect(cancelledSpy).toHaveBeenCalledWith({
        recordingId,
        jobId: activeJobId,
        progress: 0,
        stage: 'failed',
        error: 'Cancelled by user'
      });
    });

    it('should return false for non-existent job', () => {
      const cancelled = workflow.cancelAutoTranscription('non-existent-recording');
      expect(cancelled).toBe(false);
    });
  });

  describe('Status and Statistics', () => {
    beforeEach(async () => {
      await workflow.initialize();
    });

    it('should return correct auto transcription status', async () => {
      const recordingId = 'test-recording-1';
      const recordingPath = '/path/to/recording.wav';

      mockTranscriptionService.transcribeAudio = vi.fn().mockResolvedValue('job-123');
      mockFileManager.getRecordingById = vi.fn().mockResolvedValue({
        id: recordingId,
        audioFilePath: recordingPath,
      });

      // Queue a job
      const jobId = await workflow.triggerAutoTranscription(recordingId, recordingPath);

      const status = workflow.getAutoTranscriptionStatus(recordingId);

      expect(status).toEqual({
        recordingId,
        jobId,
        progress: 0,
        stage: 'queued'
      });
    });

    it('should return null for non-existent recording status', () => {
      const status = workflow.getAutoTranscriptionStatus('non-existent');
      expect(status).toBeNull();
    });

    it('should return correct queue statistics', async () => {
      const recordings = [
        { id: 'recording-1', path: '/path/1.wav' },
        { id: 'recording-2', path: '/path/2.wav' },
      ];

      mockTranscriptionService.transcribeAudio = vi.fn().mockResolvedValue('job-123');
      mockFileManager.getRecordingById = vi.fn().mockImplementation((id) => 
        Promise.resolve({ id, audioFilePath: recordings.find(r => r.id === id)?.path })
      );

      // Queue jobs
      for (const recording of recordings) {
        await workflow.triggerAutoTranscription(recording.id, recording.path);
      }

      const stats = workflow.getQueueStats();

      expect(stats).toEqual({
        queuedJobs: 2,
        activeJobs: 0,
        isProcessing: true
      });
    });

    it('should return pending and active jobs', async () => {
      const recordingId = 'test-recording-1';
      const recordingPath = '/path/to/recording.wav';

      mockTranscriptionService.transcribeAudio = vi.fn().mockResolvedValue('job-123');
      mockFileManager.getRecordingById = vi.fn().mockResolvedValue({
        id: recordingId,
        audioFilePath: recordingPath,
      });

      // Queue a job
      await workflow.triggerAutoTranscription(recordingId, recordingPath);

      const pendingJobs = workflow.getPendingJobs();
      const activeJobs = workflow.getActiveJobs();

      expect(pendingJobs).toHaveLength(1);
      expect(pendingJobs[0].recordingId).toBe(recordingId);
      expect(activeJobs).toHaveLength(0);
    });
  });

  describe('Configuration Management', () => {
    it('should update configuration', () => {
      const newConfig = {
        enabled: false,
        defaultLanguage: TranscriptionLanguage.GERMAN,
        maxRetries: 5
      };

      const configUpdatedSpy = vi.fn();
      workflow.on('configUpdated', configUpdatedSpy);

      workflow.updateConfig(newConfig);

      const currentConfig = workflow.getConfig();
      expect(currentConfig.enabled).toBe(false);
      expect(currentConfig.defaultLanguage).toBe(TranscriptionLanguage.GERMAN);
      expect(currentConfig.maxRetries).toBe(5);
      expect(configUpdatedSpy).toHaveBeenCalledWith(currentConfig);
    });

    it('should cancel pending jobs when disabled', async () => {
      await workflow.initialize();

      const recordingId = 'test-recording-1';
      const recordingPath = '/path/to/recording.wav';

      mockTranscriptionService.transcribeAudio = vi.fn().mockResolvedValue('job-123');
      mockFileManager.getRecordingById = vi.fn().mockResolvedValue({
        id: recordingId,
        audioFilePath: recordingPath,
      });

      const cancelledSpy = vi.fn();
      workflow.on('jobCancelled', cancelledSpy);

      // Queue a job
      await workflow.triggerAutoTranscription(recordingId, recordingPath);

      // Disable workflow
      workflow.updateConfig({ enabled: false });

      expect(cancelledSpy).toHaveBeenCalledWith({
        recordingId,
        jobId: expect.stringMatching(/^auto_test-recording-1_\d+$/),
        progress: 0,
        stage: 'failed',
        error: 'Automatic transcription disabled'
      });
    });

    it('should return current configuration', () => {
      const config = workflow.getConfig();
      expect(config).toEqual(mockConfig);
    });

    it('should check if workflow is enabled', () => {
      expect(workflow.isEnabled()).toBe(true);

      workflow.updateConfig({ enabled: false });
      expect(workflow.isEnabled()).toBe(false);
    });
  });

  describe('Event Handling', () => {
    beforeEach(async () => {
      await workflow.initialize();
    });

    it('should handle transcription service job completed event', async () => {
      const recordingId = 'test-recording-1';
      const jobId = 'transcription-job-123';
      const transcriptData = {
        recordingId,
        language: 'en',
        fullText: 'Test transcript',
        segments: []
      };

      const completedSpy = vi.fn();
      workflow.on('jobCompleted', completedSpy);

      mockFileManager.saveTranscript = vi.fn().mockResolvedValue(undefined);

      // Simulate active job
      (workflow as any).activeJobs.set(recordingId, jobId);

      // Emit job completed event from transcription service
      mockTranscriptionService.emit('jobCompleted', { id: jobId, recordingId }, transcriptData);

      expect(completedSpy).toHaveBeenCalledWith({
        recordingId,
        jobId,
        progress: 100,
        stage: 'completed'
      });

      expect(mockFileManager.saveTranscript).toHaveBeenCalledWith(transcriptData, recordingId);
    });

    it('should handle transcription service job failed event', async () => {
      const recordingId = 'test-recording-1';
      const jobId = 'transcription-job-123';
      const error = { message: 'Transcription failed' };

      const failedSpy = vi.fn();
      workflow.on('jobFailed', failedSpy);

      // Simulate active job
      (workflow as any).activeJobs.set(recordingId, jobId);

      // Emit job failed event from transcription service
      mockTranscriptionService.emit('jobFailed', { id: jobId, recordingId }, error);

      expect(failedSpy).toHaveBeenCalledWith({
        recordingId,
        jobId,
        progress: 0,
        stage: 'failed',
        error: error.message
      });
    });

    it('should handle transcript save errors', async () => {
      const recordingId = 'test-recording-1';
      const jobId = 'transcription-job-123';
      const transcriptData = { recordingId, fullText: 'Test' };
      const saveError = new Error('Save failed');

      const saveErrorSpy = vi.fn();
      workflow.on('transcriptSaveError', saveErrorSpy);

      mockFileManager.saveTranscript = vi.fn().mockRejectedValue(saveError);

      // Simulate active job
      (workflow as any).activeJobs.set(recordingId, jobId);

      // Emit job completed event
      mockTranscriptionService.emit('jobCompleted', { id: jobId, recordingId }, transcriptData);

      // Wait for async operations
      await new Promise(resolve => setTimeout(resolve, 10));

      expect(saveErrorSpy).toHaveBeenCalledWith({
        recordingId,
        error: saveError.message
      });
    });
  });

  describe('Retry Logic', () => {
    beforeEach(async () => {
      await workflow.initialize();
    });

    it('should retry failed jobs when enabled', async () => {
      const recordingId = 'test-recording-1';
      const recordingPath = '/path/to/recording.wav';

      mockTranscriptionService.transcribeAudio = vi.fn()
        .mockRejectedValueOnce(new Error('First attempt failed'))
        .mockResolvedValueOnce('job-123');

      mockFileManager.getRecordingById = vi.fn().mockResolvedValue({
        id: recordingId,
        audioFilePath: recordingPath,
      });

      const retrySpy = vi.fn();
      workflow.on('jobRetry', retrySpy);

      // This will trigger the retry logic internally
      await workflow.triggerAutoTranscription(recordingId, recordingPath);

      // Wait for processing
      await new Promise(resolve => setTimeout(resolve, 200));

      expect(retrySpy).toHaveBeenCalled();
    });

    it('should not retry when retry is disabled', async () => {
      workflow.updateConfig({ autoRetryOnFailure: false });

      const recordingId = 'test-recording-1';
      const recordingPath = '/path/to/recording.wav';

      mockTranscriptionService.transcribeAudio = vi.fn().mockRejectedValue(new Error('Failed'));
      mockFileManager.getRecordingById = vi.fn().mockResolvedValue({
        id: recordingId,
        audioFilePath: recordingPath,
      });

      const failedSpy = vi.fn();
      const retrySpy = vi.fn();
      workflow.on('jobFailed', failedSpy);
      workflow.on('jobRetry', retrySpy);

      await workflow.triggerAutoTranscription(recordingId, recordingPath);

      // Wait for processing
      await new Promise(resolve => setTimeout(resolve, 200));

      expect(retrySpy).not.toHaveBeenCalled();
      expect(failedSpy).toHaveBeenCalled();
    });

    it('should stop retrying after max retries reached', async () => {
      workflow.updateConfig({ maxRetries: 2 });

      const recordingId = 'test-recording-1';
      const recordingPath = '/path/to/recording.wav';

      mockTranscriptionService.transcribeAudio = vi.fn().mockRejectedValue(new Error('Always fails'));
      mockFileManager.getRecordingById = vi.fn().mockResolvedValue({
        id: recordingId,
        audioFilePath: recordingPath,
      });

      const failedSpy = vi.fn();
      const retrySpy = vi.fn();
      workflow.on('jobFailed', failedSpy);
      workflow.on('jobRetry', retrySpy);

      await workflow.triggerAutoTranscription(recordingId, recordingPath);

      // Wait for all retries to complete
      await new Promise(resolve => setTimeout(resolve, 800));

      // Should have at least 1 retry attempt and 1 final failure
      expect(retrySpy).toHaveBeenCalledTimes(1); // Should retry at least once
      expect(failedSpy).toHaveBeenCalledTimes(1); // Should fail once after retries exhausted
    });
  });

  describe('Disposal', () => {
    it('should dispose properly', async () => {
      await workflow.initialize();

      const recordingId = 'test-recording-1';
      const recordingPath = '/path/to/recording.wav';

      mockTranscriptionService.transcribeAudio = vi.fn().mockResolvedValue('job-123');
      mockFileManager.getRecordingById = vi.fn().mockResolvedValue({
        id: recordingId,
        audioFilePath: recordingPath,
      });

      // Queue a job
      await workflow.triggerAutoTranscription(recordingId, recordingPath);

      const cancelledSpy = vi.fn();
      workflow.on('jobCancelled', cancelledSpy);

      // Dispose
      workflow.dispose();

      expect(cancelledSpy).toHaveBeenCalled();
      expect(workflow.getQueueStats().queuedJobs).toBe(0);
      expect(workflow.getQueueStats().isProcessing).toBe(false);
    });
  });
});