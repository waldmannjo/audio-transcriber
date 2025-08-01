import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { TranscriptionService, TranscriptionJobStatus, TranscriptionOptions } from './TranscriptionService';
import { TranscriptionLanguage } from '../types/interfaces';
import * as path from 'path';

// Mock the WhisperService
vi.mock('./WhisperService', () => ({
  WhisperService: vi.fn().mockImplementation(() => ({
    initialize: vi.fn().mockResolvedValue(undefined),
    transcribe: vi.fn(),
    isModelAvailable: vi.fn().mockReturnValue(true),
    getAvailableModels: vi.fn().mockReturnValue([
      { language: 'en', name: 'ggml-base.en.bin', available: true },
      { language: 'de', name: 'ggml-base.bin', available: true }
    ]),
    dispose: vi.fn()
  }))
}));

describe('TranscriptionService', () => {
  let transcriptionService: TranscriptionService;
  let mockWhisperService: any;

  const testAudioPath = path.join(__dirname, '../../test-audio/test-english.wav');
  const testRecordingId = 'test-recording-123';

  beforeEach(async () => {
    // Create new service instance
    transcriptionService = new TranscriptionService();
    
    // Get the mocked whisper service
    mockWhisperService = (transcriptionService as any).whisperService;
    
    // Reset all mocks
    vi.clearAllMocks();
  });

  afterEach(() => {
    transcriptionService.dispose();
  });

  describe('initialization', () => {
    it('should initialize successfully', async () => {
      await expect(transcriptionService.initialize()).resolves.not.toThrow();
      expect(mockWhisperService.initialize).toHaveBeenCalledOnce();
    });

    it('should emit initialized event', async () => {
      const initSpy = vi.fn();
      transcriptionService.on('initialized', initSpy);
      
      await transcriptionService.initialize();
      
      expect(initSpy).toHaveBeenCalledOnce();
    });
  });

  describe('job management', () => {
    const defaultOptions: TranscriptionOptions = {
      language: TranscriptionLanguage.ENGLISH,
      temperature: 0.0,
      wordTimestamps: true
    };

    beforeEach(async () => {
      await transcriptionService.initialize();
    });

    it('should create transcription job', async () => {
      const jobCreatedSpy = vi.fn();
      transcriptionService.on('jobCreated', jobCreatedSpy);

      const jobId = await transcriptionService.transcribeAudio(
        testRecordingId,
        testAudioPath,
        defaultOptions
      );

      expect(jobId).toBeDefined();
      expect(jobId).toMatch(/^test-recording-123_\d+$/);
      expect(jobCreatedSpy).toHaveBeenCalledOnce();

      const job = transcriptionService.getJob(jobId);
      expect(job).toBeDefined();
      expect(job?.recordingId).toBe(testRecordingId);
      expect(job?.audioFilePath).toBe(testAudioPath);
      expect(job?.options.language).toBe(TranscriptionLanguage.ENGLISH);
    });

    it('should get job by ID', async () => {
      const jobId = await transcriptionService.transcribeAudio(
        testRecordingId,
        testAudioPath,
        defaultOptions
      );

      const job = transcriptionService.getJob(jobId);
      expect(job).toBeDefined();
      expect(job?.id).toBe(jobId);
    });

    it('should get jobs for recording', async () => {
      const jobId1 = await transcriptionService.transcribeAudio(
        testRecordingId,
        testAudioPath,
        defaultOptions
      );
      const jobId2 = await transcriptionService.transcribeAudio(
        testRecordingId,
        testAudioPath,
        { ...defaultOptions, language: TranscriptionLanguage.GERMAN }
      );

      // Wait a bit for jobs to be processed
      await new Promise(resolve => setTimeout(resolve, 10));

      const jobs = transcriptionService.getJobsForRecording(testRecordingId);
      expect(jobs.length).toBeGreaterThanOrEqual(1);
      
      const jobIds = jobs.map(j => j.id);
      expect(jobIds).toContain(jobId1);
    });

    it('should not cancel non-existent job', () => {
      const cancelled = transcriptionService.cancelJob('non-existent');
      expect(cancelled).toBe(false);
    });
  });

  describe('service state', () => {
    beforeEach(async () => {
      await transcriptionService.initialize();
    });

    it('should report initial state correctly', () => {
      expect(transcriptionService.isTranscribing()).toBe(false);
      expect(transcriptionService.getCurrentProgress()).toBe(0);
      expect(transcriptionService.getActiveJob()).toBeNull();
    });
  });

  describe('model management', () => {
    beforeEach(async () => {
      await transcriptionService.initialize();
    });

    it('should check model availability', () => {
      const available = transcriptionService.isModelAvailable(TranscriptionLanguage.ENGLISH);
      expect(available).toBe(true);
      expect(mockWhisperService.isModelAvailable).toHaveBeenCalledWith(TranscriptionLanguage.ENGLISH);
    });

    it('should get available models', () => {
      const models = transcriptionService.getAvailableModels();
      expect(models).toHaveLength(2);
      expect(mockWhisperService.getAvailableModels).toHaveBeenCalledOnce();
    });
  });

  describe('transcript data creation', () => {
    beforeEach(async () => {
      await transcriptionService.initialize();
    });

    it('should create valid transcript data', () => {
      const job = {
        id: 'test-job',
        recordingId: testRecordingId,
        audioFilePath: testAudioPath,
        options: { language: TranscriptionLanguage.ENGLISH },
        status: TranscriptionJobStatus.COMPLETED,
        progress: 100,
        createdAt: new Date()
      } as any;

      const result = {
        text: 'Test transcription',
        confidence: 0.95,
        language: 'en',
        segments: []
      };

      const transcriptData = transcriptionService.createTranscriptData(job, result, 1000);

      expect(transcriptData.recordingId).toBe(testRecordingId);
      expect(transcriptData.language).toBe('en');
      expect(transcriptData.model).toBe('ggml-base.en.bin');
      expect(transcriptData.confidence).toBe(0.95);
      expect(transcriptData.processingTime).toBe(1000);
      expect(transcriptData.fullText).toBe('Test transcription');
      expect(transcriptData.createdAt).toBeDefined();
    });

    it('should handle German language model name', () => {
      const job = {
        id: 'test-job',
        recordingId: testRecordingId,
        audioFilePath: testAudioPath,
        options: { language: TranscriptionLanguage.GERMAN },
        status: TranscriptionJobStatus.COMPLETED,
        progress: 100,
        createdAt: new Date()
      } as any;

      const result = {
        text: 'Test transcription',
        confidence: 0.95,
        language: 'de',
        segments: []
      };

      const transcriptData = transcriptionService.createTranscriptData(job, result, 1000);
      expect(transcriptData.model).toBe('ggml-base.bin');
    });
  });

  describe('confidence threshold filtering', () => {
    beforeEach(async () => {
      await transcriptionService.initialize();
    });

    it('should filter segments by confidence threshold', () => {
      const result = {
        text: 'High confidence Low confidence',
        confidence: 0.65,
        language: 'en',
        segments: [
          { start: 0.0, end: 2.5, text: 'High confidence', confidence: 0.9 },
          { start: 2.5, end: 5.0, text: 'Low confidence', confidence: 0.3 }
        ]
      };

      // Access the private method for testing
      const filteredResult = (transcriptionService as any).applyConfidenceThreshold(result, 0.5);

      expect(filteredResult.segments).toHaveLength(1);
      expect(filteredResult.segments[0].text).toBe('High confidence');
      expect(filteredResult.text).toBe('High confidence');
      expect(filteredResult.confidence).toBe(0.9);
    });

    it('should not filter when threshold is 0', () => {
      const result = {
        text: 'High confidence Low confidence',
        confidence: 0.65,
        language: 'en',
        segments: [
          { start: 0.0, end: 2.5, text: 'High confidence', confidence: 0.9 },
          { start: 2.5, end: 5.0, text: 'Low confidence', confidence: 0.3 }
        ]
      };

      const filteredResult = (transcriptionService as any).applyConfidenceThreshold(result, 0);

      expect(filteredResult.segments).toHaveLength(2);
      expect(filteredResult.text).toBe('High confidence Low confidence');
    });
  });

  describe('cleanup', () => {
    it('should dispose resources properly', async () => {
      await transcriptionService.initialize();

      const jobId = await transcriptionService.transcribeAudio(
        testRecordingId,
        testAudioPath,
        { language: TranscriptionLanguage.ENGLISH }
      );

      transcriptionService.dispose();

      // Whisper service should be disposed
      expect(mockWhisperService.dispose).toHaveBeenCalledOnce();

      // Should not be processing
      expect(transcriptionService.isTranscribing()).toBe(false);
      expect(transcriptionService.getActiveJob()).toBeNull();
    });
  });

  describe('progress callbacks', () => {
    beforeEach(async () => {
      await transcriptionService.initialize();
    });

    it('should register progress callback', async () => {
      const progressCallback = vi.fn();

      const jobId = await transcriptionService.transcribeAudio(
        testRecordingId,
        testAudioPath,
        { language: TranscriptionLanguage.ENGLISH },
        progressCallback
      );

      expect(jobId).toBeDefined();
      
      // Verify that the callback is registered by checking event listeners
      const listeners = transcriptionService.listeners(`progress:${jobId}`);
      expect(listeners).toHaveLength(1);
    });
  });

  describe('job status validation', () => {
    beforeEach(async () => {
      await transcriptionService.initialize();
    });

    it('should create job with correct default options', async () => {
      const jobId = await transcriptionService.transcribeAudio(
        testRecordingId,
        testAudioPath,
        { language: TranscriptionLanguage.ENGLISH }
      );

      const job = transcriptionService.getJob(jobId);
      expect(job?.options.confidenceThreshold).toBe(0.5); // Default value
      expect(job?.createdAt).toBeInstanceOf(Date);
    });

    it('should preserve custom options', async () => {
      const customOptions: TranscriptionOptions = {
        language: TranscriptionLanguage.GERMAN,
        temperature: 0.2,
        maxTokens: 1000,
        wordTimestamps: false,
        confidenceThreshold: 0.8
      };

      const jobId = await transcriptionService.transcribeAudio(
        testRecordingId,
        testAudioPath,
        customOptions
      );

      const job = transcriptionService.getJob(jobId);
      expect(job?.options.language).toBe(TranscriptionLanguage.GERMAN);
      expect(job?.options.temperature).toBe(0.2);
      expect(job?.options.maxTokens).toBe(1000);
      expect(job?.options.wordTimestamps).toBe(false);
      expect(job?.options.confidenceThreshold).toBe(0.8);
    });
  });
});