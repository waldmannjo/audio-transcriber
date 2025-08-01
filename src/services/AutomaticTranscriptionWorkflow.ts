// AutomaticTranscriptionWorkflow service for managing automatic transcription after recording completion
// Handles queue management, progress notifications, and completion handling

import { EventEmitter } from 'events';
import { TranscriptionService, TranscriptionOptions } from './TranscriptionService';
import { FileManager } from './FileManager';
import { TranscriptionLanguage, RecordingEntry, TranscriptionResult } from '../types/interfaces';

export interface AutoTranscriptionConfig {
  enabled: boolean;
  defaultLanguage: TranscriptionLanguage;
  autoRetryOnFailure: boolean;
  maxRetries: number;
  retryDelay: number;
  queueProcessingDelay: number;
}

export interface AutoTranscriptionJob {
  id: string;
  recordingId: string;
  recordingPath: string;
  language: TranscriptionLanguage;
  priority: number;
  createdAt: Date;
  attempts: number;
}

export interface AutoTranscriptionProgress {
  recordingId: string;
  jobId: string;
  progress: number;
  stage: 'queued' | 'processing' | 'completed' | 'failed';
  error?: string;
}

export class AutomaticTranscriptionWorkflow extends EventEmitter {
  private transcriptionService: TranscriptionService;
  private fileManager: FileManager;
  private config: AutoTranscriptionConfig;
  private jobQueue: AutoTranscriptionJob[] = [];
  private activeJobs: Map<string, string> = new Map(); // recordingId -> transcriptionJobId
  private activeJobDetails: Map<string, AutoTranscriptionJob> = new Map(); // recordingId -> AutoTranscriptionJob
  private isProcessing = false;
  private processingInterval: NodeJS.Timeout | null = null;

  constructor(
    transcriptionService: TranscriptionService,
    fileManager: FileManager,
    config?: Partial<AutoTranscriptionConfig>
  ) {
    super();
    this.transcriptionService = transcriptionService;
    this.fileManager = fileManager;
    this.config = {
      enabled: true,
      defaultLanguage: TranscriptionLanguage.ENGLISH,
      autoRetryOnFailure: true,
      maxRetries: 3,
      retryDelay: 5000,
      queueProcessingDelay: 1000,
      ...config
    };

    this.setupTranscriptionServiceListeners();
  }

  /**
   * Initialize the workflow
   */
  async initialize(): Promise<void> {
    this.emit('initialized');
    this.startQueueProcessing();
  }

  /**
   * Trigger automatic transcription for a completed recording
   */
  async triggerAutoTranscription(
    recordingId: string,
    recordingPath: string,
    language?: TranscriptionLanguage,
    priority: number = 0
  ): Promise<string> {
    if (!this.config.enabled) {
      throw new Error('Automatic transcription is disabled');
    }

    // Check if recording already has an active transcription job
    if (this.activeJobs.has(recordingId)) {
      const existingJobId = this.activeJobs.get(recordingId)!;
      throw new Error(`Recording ${recordingId} already has an active transcription job: ${existingJobId}`);
    }

    // Check if recording is already in queue
    const existingQueueJob = this.jobQueue.find(job => job.recordingId === recordingId);
    if (existingQueueJob) {
      throw new Error(`Recording ${recordingId} is already queued for transcription`);
    }

    // Verify recording exists before queuing
    const recording = await this.fileManager.getRecordingById(recordingId);
    if (!recording) {
      throw new Error(`Recording ${recordingId} not found`);
    }

    // Create auto-transcription job
    const jobId = `auto_${recordingId}_${Date.now()}`;
    const job: AutoTranscriptionJob = {
      id: jobId,
      recordingId,
      recordingPath,
      language: language || this.config.defaultLanguage,
      priority,
      createdAt: new Date(),
      attempts: 0
    };

    // Add to queue (higher priority jobs go first)
    this.addJobToQueue(job);

    this.emit('jobQueued', {
      recordingId,
      jobId,
      progress: 0,
      stage: 'queued' as const
    });

    // Start processing if not already running
    if (!this.isProcessing) {
      this.startQueueProcessing();
    }

    return jobId;
  }

  /**
   * Cancel automatic transcription for a recording
   */
  cancelAutoTranscription(recordingId: string): boolean {
    // Check if there's an active transcription job
    const activeJobId = this.activeJobs.get(recordingId);
    if (activeJobId) {
      const cancelled = this.transcriptionService.cancelJob(activeJobId);
      if (cancelled) {
        this.activeJobs.delete(recordingId);
        this.emit('jobCancelled', {
          recordingId,
          jobId: activeJobId,
          progress: 0,
          stage: 'failed' as const,
          error: 'Cancelled by user'
        });
        return true;
      }
    }

    // Check if there's a queued job
    const queueIndex = this.jobQueue.findIndex(job => job.recordingId === recordingId);
    if (queueIndex !== -1) {
      const job = this.jobQueue.splice(queueIndex, 1)[0];
      this.emit('jobCancelled', {
        recordingId,
        jobId: job.id,
        progress: 0,
        stage: 'failed' as const,
        error: 'Cancelled by user'
      });
      return true;
    }

    return false;
  }

  /**
   * Get the status of automatic transcription for a recording
   */
  getAutoTranscriptionStatus(recordingId: string): AutoTranscriptionProgress | null {
    // Check active jobs
    const activeJobId = this.activeJobs.get(recordingId);
    if (activeJobId) {
      const transcriptionJob = this.transcriptionService.getJob(activeJobId);
      if (transcriptionJob) {
        return {
          recordingId,
          jobId: activeJobId,
          progress: transcriptionJob.progress,
          stage: transcriptionJob.status === 'processing' ? 'processing' : 
                 transcriptionJob.status === 'completed' ? 'completed' :
                 transcriptionJob.status === 'failed' ? 'failed' : 'queued'
        };
      }
    }

    // Check queued jobs
    const queuedJob = this.jobQueue.find(job => job.recordingId === recordingId);
    if (queuedJob) {
      return {
        recordingId,
        jobId: queuedJob.id,
        progress: 0,
        stage: 'queued'
      };
    }

    return null;
  }

  /**
   * Get all pending auto-transcription jobs
   */
  getPendingJobs(): AutoTranscriptionJob[] {
    return [...this.jobQueue];
  }

  /**
   * Get all active auto-transcription jobs
   */
  getActiveJobs(): { recordingId: string; jobId: string }[] {
    return Array.from(this.activeJobs.entries()).map(([recordingId, jobId]) => ({
      recordingId,
      jobId
    }));
  }

  /**
   * Update configuration
   */
  updateConfig(newConfig: Partial<AutoTranscriptionConfig>): void {
    this.config = { ...this.config, ...newConfig };
    this.emit('configUpdated', this.config);

    // If disabled, cancel all pending jobs
    if (!this.config.enabled) {
      this.cancelAllPendingJobs();
    }
  }

  /**
   * Get current configuration
   */
  getConfig(): AutoTranscriptionConfig {
    return { ...this.config };
  }

  /**
   * Check if automatic transcription is enabled
   */
  isEnabled(): boolean {
    return this.config.enabled;
  }

  /**
   * Get queue statistics
   */
  getQueueStats(): {
    queuedJobs: number;
    activeJobs: number;
    isProcessing: boolean;
  } {
    return {
      queuedJobs: this.jobQueue.length,
      activeJobs: this.activeJobs.size,
      isProcessing: this.isProcessing
    };
  }

  /**
   * Add job to queue with priority sorting
   */
  private addJobToQueue(job: AutoTranscriptionJob): void {
    // Insert job in priority order (higher priority first)
    let insertIndex = this.jobQueue.length;
    for (let i = 0; i < this.jobQueue.length; i++) {
      if (this.jobQueue[i].priority < job.priority) {
        insertIndex = i;
        break;
      }
    }
    this.jobQueue.splice(insertIndex, 0, job);
  }

  /**
   * Start queue processing
   */
  private startQueueProcessing(): void {
    if (this.isProcessing || this.processingInterval) {
      return;
    }

    this.isProcessing = true;
    this.processingInterval = setInterval(() => {
      this.processQueue();
    }, this.config.queueProcessingDelay);

    this.emit('processingStarted');
  }

  /**
   * Stop queue processing
   */
  private stopQueueProcessing(): void {
    if (this.processingInterval) {
      clearInterval(this.processingInterval);
      this.processingInterval = null;
    }
    this.isProcessing = false;
    this.emit('processingStopped');
  }

  /**
   * Process the job queue
   */
  private async processQueue(): Promise<void> {
    if (!this.config.enabled || this.jobQueue.length === 0) {
      if (this.activeJobs.size === 0) {
        this.stopQueueProcessing();
      }
      return;
    }

    // Check if we can process more jobs (limit concurrent transcriptions)
    const maxConcurrentJobs = 2; // Configurable limit
    if (this.activeJobs.size >= maxConcurrentJobs) {
      return;
    }

    // Get next job from queue
    const job = this.jobQueue.shift();
    if (!job) {
      return;
    }

    try {
      await this.processJob(job);
    } catch (error) {
      console.error('Error processing auto-transcription job:', error);
      await this.handleJobError(job, error);
    }
  }

  /**
   * Process a single job
   */
  private async processJob(job: AutoTranscriptionJob): Promise<void> {
    job.attempts++;

    // Verify recording still exists
    const recording = await this.fileManager.getRecordingById(job.recordingId);
    if (!recording) {
      throw new Error(`Recording ${job.recordingId} not found`);
    }

    // Create transcription options
    const options: TranscriptionOptions = {
      language: job.language,
      maxRetries: 1, // We handle retries at the workflow level
      confidenceThreshold: 0.5,
      enableMixedLanguageDetection: true
    };

    // Start transcription
    const transcriptionJobId = await this.transcriptionService.transcribeAudio(
      job.recordingId,
      job.recordingPath,
      options
    );

    // Track active job
    this.activeJobs.set(job.recordingId, transcriptionJobId);
    this.activeJobDetails.set(job.recordingId, job);

    this.emit('jobStarted', {
      recordingId: job.recordingId,
      jobId: job.id,
      progress: 0,
      stage: 'processing' as const
    });
  }

  /**
   * Handle job error with retry logic
   */
  private async handleJobError(job: AutoTranscriptionJob, error: any): Promise<void> {
    const shouldRetry = this.config.autoRetryOnFailure && 
                       job.attempts < this.config.maxRetries;

    if (shouldRetry) {
      this.emit('jobRetry', {
        recordingId: job.recordingId,
        jobId: job.id,
        progress: 0,
        stage: 'queued' as const,
        error: error instanceof Error ? error.message : String(error)
      });

      // Add back to queue with delay
      setTimeout(() => {
        this.addJobToQueue(job);
      }, this.config.retryDelay);
    } else {
      this.emit('jobFailed', {
        recordingId: job.recordingId,
        jobId: job.id,
        progress: 0,
        stage: 'failed' as const,
        error: error instanceof Error ? error.message : String(error)
      });
    }
  }

  /**
   * Setup listeners for transcription service events
   */
  private setupTranscriptionServiceListeners(): void {
    this.transcriptionService.on('jobCompleted', (job, transcriptData) => {
      if (this.activeJobs.has(job.recordingId)) {
        this.activeJobs.delete(job.recordingId);
        this.activeJobDetails.delete(job.recordingId);
        
        this.emit('jobCompleted', {
          recordingId: job.recordingId,
          jobId: job.id,
          progress: 100,
          stage: 'completed' as const
        });

        // Save transcript data using FileManager
        this.saveTranscriptData(job.recordingId, transcriptData);
      }
    });

    this.transcriptionService.on('jobFailed', (job, error) => {
      if (this.activeJobs.has(job.recordingId)) {
        this.activeJobs.delete(job.recordingId);
        
        // Get the original auto-transcription job for retry logic
        const autoJob = this.activeJobDetails.get(job.recordingId);
        this.activeJobDetails.delete(job.recordingId);
        
        if (autoJob) {
          this.handleJobError(autoJob, error);
        } else {
          this.emit('jobFailed', {
            recordingId: job.recordingId,
            jobId: job.id,
            progress: 0,
            stage: 'failed' as const,
            error: error.message
          });
        }
      }
    });

    // Forward progress updates
    this.transcriptionService.on('jobStarted', (job) => {
      if (this.activeJobs.has(job.recordingId)) {
        const progressListener = (progress: number) => {
          this.emit('jobProgress', {
            recordingId: job.recordingId,
            jobId: job.id,
            progress,
            stage: 'processing' as const
          });
        };

        this.transcriptionService.on(`progress:${job.id}`, progressListener);
      }
    });
  }



  /**
   * Save transcript data using FileManager
   */
  private async saveTranscriptData(recordingId: string, transcriptData: any): Promise<void> {
    try {
      await this.fileManager.saveTranscript(transcriptData, recordingId);
    } catch (error) {
      console.error('Failed to save transcript data:', error);
      this.emit('transcriptSaveError', {
        recordingId,
        error: error instanceof Error ? error.message : String(error)
      });
    }
  }

  /**
   * Cancel all pending jobs
   */
  private cancelAllPendingJobs(): void {
    const cancelledJobs = [...this.jobQueue];
    this.jobQueue = [];

    cancelledJobs.forEach(job => {
      this.emit('jobCancelled', {
        recordingId: job.recordingId,
        jobId: job.id,
        progress: 0,
        stage: 'failed' as const,
        error: 'Automatic transcription disabled'
      });
    });

    // Cancel active jobs
    this.activeJobs.forEach((jobId, recordingId) => {
      this.transcriptionService.cancelJob(jobId);
      this.emit('jobCancelled', {
        recordingId,
        jobId,
        progress: 0,
        stage: 'failed' as const,
        error: 'Automatic transcription disabled'
      });
    });
    this.activeJobs.clear();
    this.activeJobDetails.clear();
  }

  /**
   * Dispose of the workflow
   */
  dispose(): void {
    this.stopQueueProcessing();
    this.cancelAllPendingJobs();
    this.removeAllListeners();
  }
}