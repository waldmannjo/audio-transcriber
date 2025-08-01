import { TranscriptionResult, TranscriptionLanguage, TranscriptData } from '../types/interfaces';
import { validateTranscriptionResult, validateTranscriptData } from '../types/validation';
import { WhisperService } from './WhisperService';
import { EventEmitter } from 'events';
import * as path from 'path';

// Progress callback type
export type ProgressCallback = (progress: number) => void;

// Transcription options
export interface TranscriptionOptions {
  language: TranscriptionLanguage;
  temperature?: number;
  maxTokens?: number;
  wordTimestamps?: boolean;
  confidenceThreshold?: number;
  maxRetries?: number;
  retryDelay?: number;
  enableMixedLanguageDetection?: boolean;
}

// Transcription job status
export enum TranscriptionJobStatus {
  PENDING = 'pending',
  PROCESSING = 'processing',
  COMPLETED = 'completed',
  FAILED = 'failed',
  CANCELLED = 'cancelled'
}

// Error types for transcription
export enum TranscriptionErrorType {
  MODEL_LOADING_FAILED = 'model_loading_failed',
  AUDIO_FILE_NOT_FOUND = 'audio_file_not_found',
  AUDIO_FORMAT_UNSUPPORTED = 'audio_format_unsupported',
  TRANSCRIPTION_TIMEOUT = 'transcription_timeout',
  INSUFFICIENT_MEMORY = 'insufficient_memory',
  NETWORK_ERROR = 'network_error',
  UNKNOWN_ERROR = 'unknown_error'
}

// Transcription error interface
export interface TranscriptionError {
  type: TranscriptionErrorType;
  message: string;
  details?: any;
  retryable: boolean;
}

// Transcription job interface
export interface TranscriptionJob {
  id: string;
  recordingId: string;
  audioFilePath: string;
  options: TranscriptionOptions;
  status: TranscriptionJobStatus;
  progress: number;
  result?: TranscriptionResult;
  error?: TranscriptionError;
  retryCount: number;
  createdAt: Date;
  startedAt?: Date;
  completedAt?: Date;
}

export class TranscriptionService extends EventEmitter {
  private whisperService: WhisperService;
  private jobs: Map<string, TranscriptionJob> = new Map();
  private activeJob: TranscriptionJob | null = null;
  private isProcessing = false;
  private jobQueue: TranscriptionJob[] = [];
  private initializationError: any = null;

  constructor(modelsPath?: string) {
    super();
    this.whisperService = new WhisperService(modelsPath);
  }

  /**
   * Initialize the transcription service
   */
  async initialize(): Promise<void> {
    try {
      await this.whisperService.initialize();
      
      // Check if whisper service is actually available after initialization
      if (!this.whisperService.isAvailable()) {
        throw new Error('WhisperService is not available after initialization');
      }
      
      this.emit('initialized');
    } catch (error) {
      console.warn('TranscriptionService: Failed to initialize whisper service, transcription will be unavailable:', error);
      // Emit initialized anyway to allow the app to start
      this.emit('initialized');
      // Store the initialization error for later reference
      this.initializationError = error;
    }
  }

  /**
   * Add a transcription job to the queue
   */
  async transcribeAudio(
    recordingId: string,
    audioFilePath: string,
    options: TranscriptionOptions,
    progressCallback?: ProgressCallback
  ): Promise<string> {
    // Check if service was properly initialized
    if (this.initializationError) {
      throw new Error(`TranscriptionService not available: ${this.initializationError.message}`);
    }

    // Generate unique job ID
    const jobId = `${recordingId}_${Date.now()}`;

    // Create transcription job
    const job: TranscriptionJob = {
      id: jobId,
      recordingId,
      audioFilePath,
      options: {
        ...options,
        confidenceThreshold: options.confidenceThreshold ?? 0.5,
        maxRetries: options.maxRetries ?? 3,
        retryDelay: options.retryDelay ?? 1000,
        enableMixedLanguageDetection: options.enableMixedLanguageDetection ?? false
      },
      status: TranscriptionJobStatus.PENDING,
      progress: 0,
      retryCount: 0,
      createdAt: new Date()
    };

    // Store job
    this.jobs.set(jobId, job);

    // Add progress callback if provided
    if (progressCallback) {
      this.on(`progress:${jobId}`, progressCallback);
    }

    // Add to queue
    this.jobQueue.push(job);

    // Emit job created event
    this.emit('jobCreated', job);

    // Start processing if not already processing
    if (!this.isProcessing) {
      this.processQueue();
    }

    return jobId;
  }

  /**
   * Get transcription job by ID
   */
  getJob(jobId: string): TranscriptionJob | undefined {
    return this.jobs.get(jobId);
  }

  /**
   * Get all jobs for a recording
   */
  getJobsForRecording(recordingId: string): TranscriptionJob[] {
    return Array.from(this.jobs.values()).filter(job => job.recordingId === recordingId);
  }

  /**
   * Cancel a transcription job
   */
  cancelJob(jobId: string): boolean {
    const job = this.jobs.get(jobId);
    if (!job) {
      return false;
    }

    if (job.status === TranscriptionJobStatus.PENDING) {
      // Remove from queue
      const queueIndex = this.jobQueue.findIndex(queuedJob => queuedJob.id === jobId);
      if (queueIndex !== -1) {
        this.jobQueue.splice(queueIndex, 1);
      }

      // Update job status
      job.status = TranscriptionJobStatus.CANCELLED;
      job.completedAt = new Date();

      this.emit('jobCancelled', job);
      return true;
    }

    if (job.status === TranscriptionJobStatus.PROCESSING && this.activeJob?.id === jobId) {
      // Mark for cancellation (actual cancellation depends on whisper implementation)
      job.status = TranscriptionJobStatus.CANCELLED;
      job.completedAt = new Date();

      this.emit('jobCancelled', job);
      return true;
    }

    return false;
  }

  /**
   * Check if the service is currently transcribing
   */
  isTranscribing(): boolean {
    return this.isProcessing;
  }

  /**
   * Get current transcription progress
   */
  getCurrentProgress(): number {
    return this.activeJob?.progress ?? 0;
  }

  /**
   * Get active job
   */
  getActiveJob(): TranscriptionJob | null {
    return this.activeJob;
  }

  /**
   * Check if a model is available for the specified language
   */
  isModelAvailable(language: TranscriptionLanguage): boolean {
    return this.whisperService.isModelAvailable(language);
  }

  /**
   * Get available models
   */
  getAvailableModels() {
    return this.whisperService.getAvailableModels();
  }

  /**
   * Create transcript data from transcription result
   */
  createTranscriptData(
    job: TranscriptionJob,
    result: TranscriptionResult,
    processingTime: number
  ): TranscriptData {
    const transcriptData: TranscriptData = {
      recordingId: job.recordingId,
      language: result.language,
      model: this.getModelNameForLanguage(job.options.language),
      confidence: result.confidence,
      processingTime,
      fullText: result.text,
      segments: result.segments,
      createdAt: new Date().toISOString()
    };

    return validateTranscriptData(transcriptData);
  }

  /**
   * Process the transcription queue
   */
  private async processQueue(): Promise<void> {
    if (this.isProcessing || this.jobQueue.length === 0) {
      return;
    }

    this.isProcessing = true;
    this.emit('processingStarted');

    // Use setTimeout to allow other operations to complete first
    setTimeout(async () => {
      while (this.jobQueue.length > 0) {
        const job = this.jobQueue.shift();
        if (!job || job.status === TranscriptionJobStatus.CANCELLED) {
          continue;
        }

        await this.processJob(job);
      }

      this.isProcessing = false;
      this.activeJob = null;
      this.emit('processingCompleted');
    }, 0);
  }

  /**
   * Process a single transcription job
   */
  private async processJob(job: TranscriptionJob): Promise<void> {
    this.activeJob = job;
    job.status = TranscriptionJobStatus.PROCESSING;
    job.startedAt = new Date();
    job.progress = 0;

    this.emit('jobStarted', job);
    this.emit(`progress:${job.id}`, 0);

    let progressInterval: NodeJS.Timeout | null = null;

    try {
      // Validate job before processing
      await this.validateJobForProcessing(job);

      // Simulate progress updates during transcription
      progressInterval = setInterval(() => {
        if (job.status === TranscriptionJobStatus.PROCESSING) {
          job.progress = Math.min(job.progress + 10, 90);
          this.emit(`progress:${job.id}`, job.progress);
        }
      }, 500);

      // Perform transcription with retry logic
      const result = await this.performTranscriptionWithRetry(job);

      if (progressInterval) {
        clearInterval(progressInterval);
        progressInterval = null;
      }

      // Check if job was cancelled during processing
      if (job.status === TranscriptionJobStatus.CANCELLED) {
        return;
      }

      // Validate and process result
      const validatedResult = validateTranscriptionResult(result);
      const processedResult = await this.postProcessTranscriptionResult(job, validatedResult);

      // Complete job
      job.result = processedResult;
      job.status = TranscriptionJobStatus.COMPLETED;
      job.progress = 100;
      job.completedAt = new Date();

      // Create transcript data
      const processingTime = job.completedAt.getTime() - (job.startedAt?.getTime() ?? 0);
      const transcriptData = this.createTranscriptData(job, processedResult, processingTime);

      this.emit('jobCompleted', job, transcriptData);
      this.emit(`progress:${job.id}`, 100);

    } catch (error) {
      if (progressInterval) {
        clearInterval(progressInterval);
      }

      // Handle transcription error with retry logic
      await this.handleTranscriptionError(job, error);
    }
  }

  /**
   * Validate job before processing
   */
  private async validateJobForProcessing(job: TranscriptionJob): Promise<void> {
    // Check if model is available
    if (!this.whisperService.isModelAvailable(job.options.language)) {
      throw this.createTranscriptionError(
        TranscriptionErrorType.MODEL_LOADING_FAILED,
        `Model for language ${job.options.language} is not available`,
        { language: job.options.language },
        false
      );
    }

    // Check if audio file exists (basic validation)
    try {
      const fs = await import('fs');
      if (!fs.existsSync(job.audioFilePath)) {
        throw this.createTranscriptionError(
          TranscriptionErrorType.AUDIO_FILE_NOT_FOUND,
          `Audio file not found: ${job.audioFilePath}`,
          { filePath: job.audioFilePath },
          false
        );
      }
    } catch (error) {
      if (error instanceof Error && error.message.includes('not found')) {
        throw error;
      }
      // If we can't check file existence, continue (might be in a different environment)
    }
  }

  /**
   * Perform transcription with retry logic
   */
  private async performTranscriptionWithRetry(job: TranscriptionJob): Promise<TranscriptionResult> {
    let lastError: any = null;

    for (let attempt = 0; attempt <= (job.options.maxRetries ?? 3); attempt++) {
      try {
        // Check if job was cancelled
        if (job.status === TranscriptionJobStatus.CANCELLED) {
          throw new Error('Job was cancelled');
        }

        // Perform transcription
        const result = await this.whisperService.transcribe(job.audioFilePath, {
          language: job.options.language,
          temperature: job.options.temperature,
          maxTokens: job.options.maxTokens,
          wordTimestamps: job.options.wordTimestamps
        });

        // If successful, return result
        return result;

      } catch (error) {
        lastError = error;
        job.retryCount = attempt;

        // Classify error
        const transcriptionError = this.classifyError(error);

        // If error is not retryable or we've exhausted retries, throw
        if (!transcriptionError.retryable || attempt >= (job.options.maxRetries ?? 3)) {
          throw transcriptionError;
        }

        // Wait before retry
        if (job.options.retryDelay && job.options.retryDelay > 0) {
          await new Promise(resolve => setTimeout(resolve, job.options.retryDelay! * (attempt + 1)));
        }

        // Emit retry event
        this.emit('jobRetry', job, attempt + 1, transcriptionError);
      }
    }

    // This should never be reached, but just in case
    throw lastError;
  }

  /**
   * Post-process transcription result
   */
  private async postProcessTranscriptionResult(
    job: TranscriptionJob,
    result: TranscriptionResult
  ): Promise<TranscriptionResult> {
    // Apply confidence threshold filtering
    let processedResult = this.applyConfidenceThreshold(result, job.options.confidenceThreshold!);

    // Handle mixed language detection if enabled
    if (job.options.enableMixedLanguageDetection) {
      processedResult = await this.handleMixedLanguageDetection(job, processedResult);
    }

    return processedResult;
  }

  /**
   * Handle mixed language detection
   */
  private async handleMixedLanguageDetection(
    job: TranscriptionJob,
    result: TranscriptionResult
  ): Promise<TranscriptionResult> {
    // Simple heuristic: if confidence is low, try the other language
    if (result.confidence < 0.6) {
      const alternativeLanguage = job.options.language === TranscriptionLanguage.ENGLISH 
        ? TranscriptionLanguage.GERMAN 
        : TranscriptionLanguage.ENGLISH;

      if (this.whisperService.isModelAvailable(alternativeLanguage)) {
        try {
          const alternativeResult = await this.whisperService.transcribe(job.audioFilePath, {
            language: alternativeLanguage,
            temperature: job.options.temperature,
            maxTokens: job.options.maxTokens,
            wordTimestamps: job.options.wordTimestamps
          });

          const validatedAlternative = validateTranscriptionResult(alternativeResult);

          // If alternative result has higher confidence, use it
          if (validatedAlternative.confidence > result.confidence) {
            this.emit('languageDetected', job, alternativeLanguage, validatedAlternative.confidence);
            return validatedAlternative;
          }
        } catch (error) {
          // If alternative transcription fails, continue with original result
          console.warn('Alternative language transcription failed:', error);
        }
      }
    }

    return result;
  }

  /**
   * Handle transcription error with retry logic
   */
  private async handleTranscriptionError(job: TranscriptionJob, error: any): Promise<void> {
    // Check if this is already a TranscriptionError
    const transcriptionError = (error && typeof error === 'object' && 'type' in error && 'retryable' in error)
      ? error as TranscriptionError
      : this.classifyError(error);

    job.error = transcriptionError;
    job.status = TranscriptionJobStatus.FAILED;
    job.completedAt = new Date();

    this.emit('jobFailed', job, transcriptionError);
  }

  /**
   * Classify error type for retry logic
   */
  private classifyError(error: any): TranscriptionError {
    const errorMessage = error instanceof Error ? error.message : String(error);
    const lowerMessage = errorMessage.toLowerCase();

    if (lowerMessage.includes('model') && lowerMessage.includes('not found')) {
      return this.createTranscriptionError(
        TranscriptionErrorType.MODEL_LOADING_FAILED,
        errorMessage,
        error,
        false
      );
    }

    if (lowerMessage.includes('file not found') || lowerMessage.includes('no such file')) {
      return this.createTranscriptionError(
        TranscriptionErrorType.AUDIO_FILE_NOT_FOUND,
        errorMessage,
        error,
        false
      );
    }

    if (lowerMessage.includes('format') || lowerMessage.includes('codec')) {
      return this.createTranscriptionError(
        TranscriptionErrorType.AUDIO_FORMAT_UNSUPPORTED,
        errorMessage,
        error,
        false
      );
    }

    if (lowerMessage.includes('timeout') || lowerMessage.includes('timed out')) {
      return this.createTranscriptionError(
        TranscriptionErrorType.TRANSCRIPTION_TIMEOUT,
        errorMessage,
        error,
        true
      );
    }

    if (lowerMessage.includes('memory') || lowerMessage.includes('out of memory')) {
      return this.createTranscriptionError(
        TranscriptionErrorType.INSUFFICIENT_MEMORY,
        errorMessage,
        error,
        true
      );
    }

    if (lowerMessage.includes('network') || lowerMessage.includes('connection')) {
      return this.createTranscriptionError(
        TranscriptionErrorType.NETWORK_ERROR,
        errorMessage,
        error,
        true
      );
    }

    // Default to unknown error, retryable
    return this.createTranscriptionError(
      TranscriptionErrorType.UNKNOWN_ERROR,
      errorMessage,
      error,
      true
    );
  }

  /**
   * Create a structured transcription error
   */
  private createTranscriptionError(
    type: TranscriptionErrorType,
    message: string,
    details?: any,
    retryable: boolean = true
  ): TranscriptionError {
    return {
      type,
      message,
      details,
      retryable
    };
  }

  /**
   * Apply confidence threshold to filter low-confidence segments
   */
  private applyConfidenceThreshold(
    result: TranscriptionResult,
    threshold: number
  ): TranscriptionResult {
    if (threshold <= 0) {
      return result;
    }

    // Filter segments by confidence
    const filteredSegments = result.segments.filter(segment => segment.confidence >= threshold);

    // Rebuild full text from filtered segments
    const filteredText = filteredSegments.map(segment => segment.text).join(' ').trim();

    // Recalculate overall confidence
    const avgConfidence = filteredSegments.length > 0
      ? filteredSegments.reduce((sum, seg) => sum + seg.confidence, 0) / filteredSegments.length
      : 0;

    return {
      ...result,
      text: filteredText,
      confidence: avgConfidence,
      segments: filteredSegments
    };
  }

  /**
   * Get model name for a language
   */
  private getModelNameForLanguage(language: TranscriptionLanguage): string {
    switch (language) {
      case TranscriptionLanguage.ENGLISH:
        return 'ggml-base.en.bin';
      case TranscriptionLanguage.GERMAN:
        return 'ggml-base.bin';
      default:
        return 'unknown';
    }
  }

  /**
   * Check if transcription service is available
   */
  isAvailable(): boolean {
    return this.initializationError === null;
  }

  /**
   * Get initialization error if any
   */
  getInitializationError(): any {
    return this.initializationError;
  }

  /**
   * Clean up resources
   */
  dispose(): void {
    // Cancel all pending jobs
    this.jobQueue.forEach(job => {
      job.status = TranscriptionJobStatus.CANCELLED;
      job.completedAt = new Date();
    });
    this.jobQueue = [];

    // Cancel active job
    if (this.activeJob && this.activeJob.status === TranscriptionJobStatus.PROCESSING) {
      this.activeJob.status = TranscriptionJobStatus.CANCELLED;
      this.activeJob.completedAt = new Date();
    }

    // Cancel all jobs in the jobs map
    this.jobs.forEach(job => {
      if (job.status === TranscriptionJobStatus.PENDING || job.status === TranscriptionJobStatus.PROCESSING) {
        job.status = TranscriptionJobStatus.CANCELLED;
        job.completedAt = new Date();
      }
    });

    this.activeJob = null;
    this.isProcessing = false;

    // Dispose whisper service
    this.whisperService.dispose();

    // Remove all listeners
    this.removeAllListeners();
  }
}

// Export a singleton instance
export const transcriptionService = new TranscriptionService();