import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { 
  TranscriptionService, 
  TranscriptionJobStatus, 
  TranscriptionOptions,
  TranscriptionErrorType 
} from './TranscriptionService';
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

// Mock fs module
vi.mock('fs', () => ({
  existsSync: vi.fn().mockReturnValue(true)
}));

describe('TranscriptionService - Error Handling and Retry Logic', () => {
  let transcriptionService: TranscriptionService;
  let mockWhisperService: any;

  const testAudioPath = path.join(__dirname, '../../test-audio/test-english.wav');
  const testRecordingId = 'test-recording-123';

  beforeEach(async () => {
    transcriptionService = new TranscriptionService();
    mockWhisperService = (transcriptionService as any).whisperService;
    await transcriptionService.initialize();
    vi.clearAllMocks();
  });

  afterEach(() => {
    transcriptionService.dispose();
  });

  describe('error classification', () => {
    it('should classify model loading errors correctly', () => {
      const error = new Error('Model not found');
      const classifiedError = (transcriptionService as any).classifyError(error);
      
      expect(classifiedError.type).toBe(TranscriptionErrorType.MODEL_LOADING_FAILED);
      expect(classifiedError.retryable).toBe(false);
    });

    it('should classify file not found errors correctly', () => {
      const error = new Error('Audio file not found');
      const classifiedError = (transcriptionService as any).classifyError(error);
      
      expect(classifiedError.type).toBe(TranscriptionErrorType.AUDIO_FILE_NOT_FOUND);
      expect(classifiedError.retryable).toBe(false);
    });

    it('should classify timeout errors as retryable', () => {
      const error = new Error('Operation timed out');
      const classifiedError = (transcriptionService as any).classifyError(error);
      
      expect(classifiedError.type).toBe(TranscriptionErrorType.TRANSCRIPTION_TIMEOUT);
      expect(classifiedError.retryable).toBe(true);
    });

    it('should classify memory errors as retryable', () => {
      const error = new Error('Out of memory');
      const classifiedError = (transcriptionService as any).classifyError(error);
      
      expect(classifiedError.type).toBe(TranscriptionErrorType.INSUFFICIENT_MEMORY);
      expect(classifiedError.retryable).toBe(true);
    });

    it('should classify unknown errors as retryable', () => {
      const error = new Error('Some unknown error');
      const classifiedError = (transcriptionService as any).classifyError(error);
      
      expect(classifiedError.type).toBe(TranscriptionErrorType.UNKNOWN_ERROR);
      expect(classifiedError.retryable).toBe(true);
    });
  });

  describe('retry logic', () => {
    it('should retry on retryable errors', async () => {
      const jobFailedSpy = vi.fn();
      const jobRetrySpy = vi.fn();
      
      transcriptionService.on('jobFailed', jobFailedSpy);
      transcriptionService.on('jobRetry', jobRetrySpy);

      // Mock transcribe to fail twice then succeed
      let callCount = 0;
      mockWhisperService.transcribe.mockImplementation(() => {
        callCount++;
        if (callCount <= 2) {
          throw new Error('Operation timed out'); // Retryable error
        }
        return Promise.resolve({
          text: 'Success after retry',
          confidence: 0.9,
          language: 'en',
          segments: []
        });
      });

      const jobId = await transcriptionService.transcribeAudio(
        testRecordingId,
        testAudioPath,
        { 
          language: TranscriptionLanguage.ENGLISH,
          maxRetries: 3,
          retryDelay: 10 // Short delay for testing
        }
      );

      // Wait for processing to complete
      await new Promise(resolve => {
        transcriptionService.on('jobCompleted', resolve);
      });

      const job = transcriptionService.getJob(jobId);
      expect(job?.status).toBe(TranscriptionJobStatus.COMPLETED);
      expect(job?.result?.text).toBe('Success after retry');
      expect(job?.retryCount).toBe(2);
      expect(mockWhisperService.transcribe).toHaveBeenCalledTimes(3);
      expect(jobRetrySpy).toHaveBeenCalledTimes(2);
    });

    it('should not retry on non-retryable errors', async () => {
      const jobFailedSpy = vi.fn();
      const jobRetrySpy = vi.fn();
      
      transcriptionService.on('jobFailed', jobFailedSpy);
      transcriptionService.on('jobRetry', jobRetrySpy);

      mockWhisperService.transcribe.mockRejectedValue(new Error('Model not found'));

      const jobId = await transcriptionService.transcribeAudio(
        testRecordingId,
        testAudioPath,
        { 
          language: TranscriptionLanguage.ENGLISH,
          maxRetries: 3
        }
      );

      // Wait for processing to complete
      await new Promise(resolve => {
        transcriptionService.on('jobFailed', resolve);
      });

      const job = transcriptionService.getJob(jobId);
      expect(job?.status).toBe(TranscriptionJobStatus.FAILED);
      expect(job?.error?.type).toBe(TranscriptionErrorType.MODEL_LOADING_FAILED);
      expect(job?.retryCount).toBe(0);
      expect(mockWhisperService.transcribe).toHaveBeenCalledTimes(1);
      expect(jobRetrySpy).not.toHaveBeenCalled();
    });

    it('should fail after exhausting all retries', async () => {
      const jobFailedSpy = vi.fn();
      const jobRetrySpy = vi.fn();
      
      transcriptionService.on('jobFailed', jobFailedSpy);
      transcriptionService.on('jobRetry', jobRetrySpy);

      mockWhisperService.transcribe.mockRejectedValue(new Error('Operation timed out'));

      const jobId = await transcriptionService.transcribeAudio(
        testRecordingId,
        testAudioPath,
        { 
          language: TranscriptionLanguage.ENGLISH,
          maxRetries: 2,
          retryDelay: 10
        }
      );

      // Wait for processing to complete
      await new Promise(resolve => {
        transcriptionService.on('jobFailed', resolve);
      });

      const job = transcriptionService.getJob(jobId);
      expect(job?.status).toBe(TranscriptionJobStatus.FAILED);
      expect(job?.error?.type).toBe(TranscriptionErrorType.TRANSCRIPTION_TIMEOUT);
      expect(job?.retryCount).toBe(2);
      expect(mockWhisperService.transcribe).toHaveBeenCalledTimes(3); // Initial + 2 retries
      expect(jobRetrySpy).toHaveBeenCalledTimes(2);
    });

    it('should respect retry delay', async () => {
      const startTime = Date.now();
      
      mockWhisperService.transcribe.mockRejectedValue(new Error('Operation timed out'));

      const jobId = await transcriptionService.transcribeAudio(
        testRecordingId,
        testAudioPath,
        { 
          language: TranscriptionLanguage.ENGLISH,
          maxRetries: 1,
          retryDelay: 100
        }
      );

      // Wait for processing to complete
      await new Promise(resolve => {
        transcriptionService.on('jobFailed', resolve);
      });

      const endTime = Date.now();
      const elapsed = endTime - startTime;
      
      // Should have waited at least the retry delay
      expect(elapsed).toBeGreaterThan(100);
    });
  });

  describe('model availability validation', () => {
    it('should fail immediately if model is not available', async () => {
      mockWhisperService.isModelAvailable.mockReturnValue(false);

      const jobId = await transcriptionService.transcribeAudio(
        testRecordingId,
        testAudioPath,
        { language: TranscriptionLanguage.ENGLISH }
      );

      // Wait for processing to complete
      await new Promise(resolve => {
        transcriptionService.on('jobFailed', resolve);
      });

      const job = transcriptionService.getJob(jobId);
      expect(job?.status).toBe(TranscriptionJobStatus.FAILED);
      expect(job?.error?.type).toBe(TranscriptionErrorType.MODEL_LOADING_FAILED);
      expect(job?.error?.retryable).toBe(false);
      expect(mockWhisperService.transcribe).not.toHaveBeenCalled();
    });
  });

  describe('mixed language detection', () => {
    it('should try alternative language when confidence is low', async () => {
      const lowConfidenceResult = {
        text: 'Low confidence transcription',
        confidence: 0.4,
        language: 'en',
        segments: []
      };

      const highConfidenceResult = {
        text: 'High confidence German transcription',
        confidence: 0.9,
        language: 'de',
        segments: []
      };

      let callCount = 0;
      mockWhisperService.transcribe.mockImplementation((audioPath, options) => {
        callCount++;
        if (callCount === 1) {
          return Promise.resolve(lowConfidenceResult);
        } else {
          return Promise.resolve(highConfidenceResult);
        }
      });

      const languageDetectedSpy = vi.fn();
      transcriptionService.on('languageDetected', languageDetectedSpy);

      const jobId = await transcriptionService.transcribeAudio(
        testRecordingId,
        testAudioPath,
        { 
          language: TranscriptionLanguage.ENGLISH,
          enableMixedLanguageDetection: true
        }
      );

      // Wait for processing to complete
      await new Promise(resolve => {
        transcriptionService.on('jobCompleted', resolve);
      });

      const job = transcriptionService.getJob(jobId);
      expect(job?.status).toBe(TranscriptionJobStatus.COMPLETED);
      expect(job?.result?.text).toBe('High confidence German transcription');
      expect(job?.result?.confidence).toBe(0.9);
      expect(mockWhisperService.transcribe).toHaveBeenCalledTimes(2);
      expect(languageDetectedSpy).toHaveBeenCalledWith(
        job,
        TranscriptionLanguage.GERMAN,
        0.9
      );
    });

    it('should keep original result if alternative language has lower confidence', async () => {
      const originalResult = {
        text: 'Original transcription',
        confidence: 0.5,
        language: 'en',
        segments: []
      };

      const alternativeResult = {
        text: 'Alternative transcription',
        confidence: 0.3,
        language: 'de',
        segments: []
      };

      let callCount = 0;
      mockWhisperService.transcribe.mockImplementation(() => {
        callCount++;
        return Promise.resolve(callCount === 1 ? originalResult : alternativeResult);
      });

      const jobId = await transcriptionService.transcribeAudio(
        testRecordingId,
        testAudioPath,
        { 
          language: TranscriptionLanguage.ENGLISH,
          enableMixedLanguageDetection: true
        }
      );

      // Wait for processing to complete
      await new Promise(resolve => {
        transcriptionService.on('jobCompleted', resolve);
      });

      const job = transcriptionService.getJob(jobId);
      expect(job?.result?.text).toBe('Original transcription');
      expect(job?.result?.confidence).toBe(0.5);
    });

    it('should handle alternative language transcription failure gracefully', async () => {
      const originalResult = {
        text: 'Original transcription',
        confidence: 0.4,
        language: 'en',
        segments: []
      };

      let callCount = 0;
      mockWhisperService.transcribe.mockImplementation(() => {
        callCount++;
        if (callCount === 1) {
          return Promise.resolve(originalResult);
        } else {
          throw new Error('Alternative transcription failed');
        }
      });

      const jobId = await transcriptionService.transcribeAudio(
        testRecordingId,
        testAudioPath,
        { 
          language: TranscriptionLanguage.ENGLISH,
          enableMixedLanguageDetection: true
        }
      );

      // Wait for processing to complete
      await new Promise(resolve => {
        transcriptionService.on('jobCompleted', resolve);
      });

      const job = transcriptionService.getJob(jobId);
      expect(job?.status).toBe(TranscriptionJobStatus.COMPLETED);
      expect(job?.result?.text).toBe('Original transcription');
    });
  });

  describe('job validation', () => {
    it('should validate job options correctly', async () => {
      const jobId = await transcriptionService.transcribeAudio(
        testRecordingId,
        testAudioPath,
        { 
          language: TranscriptionLanguage.ENGLISH,
          maxRetries: 5,
          retryDelay: 2000,
          enableMixedLanguageDetection: true
        }
      );

      const job = transcriptionService.getJob(jobId);
      expect(job?.options.maxRetries).toBe(5);
      expect(job?.options.retryDelay).toBe(2000);
      expect(job?.options.enableMixedLanguageDetection).toBe(true);
    });

    it('should use default values for optional parameters', async () => {
      const jobId = await transcriptionService.transcribeAudio(
        testRecordingId,
        testAudioPath,
        { language: TranscriptionLanguage.ENGLISH }
      );

      const job = transcriptionService.getJob(jobId);
      expect(job?.options.maxRetries).toBe(3);
      expect(job?.options.retryDelay).toBe(1000);
      expect(job?.options.enableMixedLanguageDetection).toBe(false);
      expect(job?.retryCount).toBe(0);
    });
  });

  describe('error details preservation', () => {
    it('should preserve error details in transcription error', async () => {
      const originalError = new Error('Detailed error message');
      originalError.stack = 'Error stack trace';
      
      mockWhisperService.transcribe.mockRejectedValue(originalError);

      const jobId = await transcriptionService.transcribeAudio(
        testRecordingId,
        testAudioPath,
        { language: TranscriptionLanguage.ENGLISH }
      );

      // Wait for processing to complete
      await new Promise(resolve => {
        transcriptionService.on('jobFailed', resolve);
      });

      const job = transcriptionService.getJob(jobId);
      expect(job?.error?.message).toBe('Detailed error message');
      expect(job?.error?.details).toBe(originalError);
    });
  });
});