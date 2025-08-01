// IPC Client for renderer process
// This module provides a clean interface for communicating with the main process

import { RecordingEntry, TranscriptionResult } from '../types/interfaces';

export interface IPCClient {
  // Recording operations
  startRecording(): Promise<{ success: boolean }>;
  stopRecording(): Promise<string>;
  
  // File operations
  getRecordings(): Promise<RecordingEntry[]>;
  getRecordingById(id: string): Promise<RecordingEntry | null>;
  deleteRecording(id: string): Promise<{ success: boolean }>;
  
  // Transcription operations
  transcribeRecording(id: string, language: 'en' | 'de'): Promise<{ jobId: string; success: boolean }>;
  exportTranscript(id: string, format: 'txt' | 'json'): Promise<string>;
  getTranscriptionJobStatus(jobId: string): Promise<any>;
  cancelTranscriptionJob(jobId: string): Promise<{ cancelled: boolean }>;
  
  // Storage operations
  getStorageStats(): Promise<{ totalRecordings: number; totalSize: number; totalDuration: number }>;
  checkStorageSpace(): Promise<{ isLowSpace: boolean; availableBytes: number; usedBytes: number; warningMessage?: string; recommendedCleanup?: RecordingEntry[] }>;
  cleanupOldRecordings(options: { olderThanDays?: number; keepMostRecent?: number; dryRun?: boolean }): Promise<any>;
  
  // Automatic transcription workflow operations
  triggerAutoTranscription(recordingId: string, recordingPath: string, language?: 'en' | 'de', priority?: number): Promise<{ jobId: string; success: boolean }>;
  cancelAutoTranscription(recordingId: string): Promise<{ cancelled: boolean }>;
  getAutoTranscriptionStatus(recordingId: string): Promise<any>;
  getAutoTranscriptionQueueStats(): Promise<{ queuedJobs: number; activeJobs: number; isProcessing: boolean }>;
  updateAutoTranscriptionConfig(config: any): Promise<any>;
  getAutoTranscriptionConfig(): Promise<any>;
  
  // Event listeners
  onRecordingStarted(callback: () => void): void;
  onRecordingStopped(callback: (filePath: string) => void): void;
  onRecordingDurationUpdate(callback: (duration: number) => void): void;
  onRecordingError(callback: (error: string) => void): void;
  onTranscriptionStarted(callback: (recordingId: string) => void): void;
  onTranscriptionProgress(callback: (recordingId: string, progress: number) => void): void;
  onTranscriptionCompleted(callback: (recordingId: string, result: TranscriptionResult) => void): void;
  onTranscriptionError(callback: (recordingId: string, error: string) => void): void;
  
  // Automatic transcription workflow events
  onAutoTranscriptionQueued(callback: (progress: any) => void): void;
  onAutoTranscriptionStarted(callback: (recordingId: string, jobId: string) => void): void;
  onAutoTranscriptionProgress(callback: (recordingId: string, progress: number) => void): void;
  onAutoTranscriptionCompleted(callback: (recordingId: string) => void): void;
  onAutoTranscriptionFailed(callback: (recordingId: string, error: string) => void): void;
  onAutoTranscriptionRetry(callback: (recordingId: string, error: string) => void): void;
  onAutoTranscriptionCancelled(callback: (recordingId: string) => void): void;
  
  // Event management
  removeAllListeners(channel: string): void;
  removeListener(channel: string, callback: (...args: any[]) => void): void;
}

export class ElectronIPCClient implements IPCClient {
  private electronAPI: typeof window.electronAPI;

  constructor() {
    if (!window.electronAPI) {
      throw new Error('Electron API not available. Make sure the preload script is loaded.');
    }
    this.electronAPI = window.electronAPI;
  }

  // Recording operations
  async startRecording(): Promise<{ success: boolean }> {
    try {
      return await this.electronAPI.startRecording();
    } catch (error) {
      throw new Error(`Failed to start recording: ${error instanceof Error ? error.message : String(error)}`);
    }
  }

  async stopRecording(): Promise<string> {
    try {
      return await this.electronAPI.stopRecording();
    } catch (error) {
      throw new Error(`Failed to stop recording: ${error instanceof Error ? error.message : String(error)}`);
    }
  }

  // File operations
  async getRecordings(): Promise<RecordingEntry[]> {
    try {
      return await this.electronAPI.getRecordings();
    } catch (error) {
      throw new Error(`Failed to get recordings: ${error instanceof Error ? error.message : String(error)}`);
    }
  }

  async getRecordingById(id: string): Promise<RecordingEntry | null> {
    try {
      return await this.electronAPI.getRecordingById(id);
    } catch (error) {
      throw new Error(`Failed to get recording by ID: ${error instanceof Error ? error.message : String(error)}`);
    }
  }

  async deleteRecording(id: string): Promise<{ success: boolean }> {
    try {
      return await this.electronAPI.deleteRecording(id);
    } catch (error) {
      throw new Error(`Failed to delete recording: ${error instanceof Error ? error.message : String(error)}`);
    }
  }

  // Transcription operations
  async transcribeRecording(id: string, language: 'en' | 'de'): Promise<{ jobId: string; success: boolean }> {
    try {
      return await this.electronAPI.transcribeRecording(id, language);
    } catch (error) {
      throw new Error(`Failed to start transcription: ${error instanceof Error ? error.message : String(error)}`);
    }
  }

  async exportTranscript(id: string, format: 'txt' | 'json'): Promise<string> {
    try {
      return await this.electronAPI.exportTranscript(id, format);
    } catch (error) {
      throw new Error(`Failed to export transcript: ${error instanceof Error ? error.message : String(error)}`);
    }
  }

  async getTranscriptionJobStatus(jobId: string): Promise<any> {
    try {
      return await this.electronAPI.getTranscriptionJobStatus(jobId);
    } catch (error) {
      throw new Error(`Failed to get transcription job status: ${error instanceof Error ? error.message : String(error)}`);
    }
  }

  async cancelTranscriptionJob(jobId: string): Promise<{ cancelled: boolean }> {
    try {
      return await this.electronAPI.cancelTranscriptionJob(jobId);
    } catch (error) {
      throw new Error(`Failed to cancel transcription job: ${error instanceof Error ? error.message : String(error)}`);
    }
  }

  // Storage operations
  async getStorageStats(): Promise<{ totalRecordings: number; totalSize: number; totalDuration: number }> {
    try {
      return await this.electronAPI.getStorageStats();
    } catch (error) {
      throw new Error(`Failed to get storage stats: ${error instanceof Error ? error.message : String(error)}`);
    }
  }

  async checkStorageSpace(): Promise<{ isLowSpace: boolean; availableBytes: number; usedBytes: number; warningMessage?: string; recommendedCleanup?: RecordingEntry[] }> {
    try {
      return await this.electronAPI.checkStorageSpace();
    } catch (error) {
      throw new Error(`Failed to check storage space: ${error instanceof Error ? error.message : String(error)}`);
    }
  }

  async cleanupOldRecordings(options: { olderThanDays?: number; keepMostRecent?: number; dryRun?: boolean }): Promise<any> {
    try {
      return await this.electronAPI.cleanupOldRecordings(options);
    } catch (error) {
      throw new Error(`Failed to cleanup old recordings: ${error instanceof Error ? error.message : String(error)}`);
    }
  }

  // Automatic transcription workflow operations
  async triggerAutoTranscription(recordingId: string, recordingPath: string, language?: 'en' | 'de', priority?: number): Promise<{ jobId: string; success: boolean }> {
    try {
      return await this.electronAPI.triggerAutoTranscription(recordingId, recordingPath, language, priority);
    } catch (error) {
      throw new Error(`Failed to trigger auto-transcription: ${error instanceof Error ? error.message : String(error)}`);
    }
  }

  async cancelAutoTranscription(recordingId: string): Promise<{ cancelled: boolean }> {
    try {
      return await this.electronAPI.cancelAutoTranscription(recordingId);
    } catch (error) {
      throw new Error(`Failed to cancel auto-transcription: ${error instanceof Error ? error.message : String(error)}`);
    }
  }

  async getAutoTranscriptionStatus(recordingId: string): Promise<any> {
    try {
      return await this.electronAPI.getAutoTranscriptionStatus(recordingId);
    } catch (error) {
      throw new Error(`Failed to get auto-transcription status: ${error instanceof Error ? error.message : String(error)}`);
    }
  }

  async getAutoTranscriptionQueueStats(): Promise<{ queuedJobs: number; activeJobs: number; isProcessing: boolean }> {
    try {
      return await this.electronAPI.getAutoTranscriptionQueueStats();
    } catch (error) {
      throw new Error(`Failed to get auto-transcription queue stats: ${error instanceof Error ? error.message : String(error)}`);
    }
  }

  async updateAutoTranscriptionConfig(config: any): Promise<any> {
    try {
      return await this.electronAPI.updateAutoTranscriptionConfig(config);
    } catch (error) {
      throw new Error(`Failed to update auto-transcription config: ${error instanceof Error ? error.message : String(error)}`);
    }
  }

  async getAutoTranscriptionConfig(): Promise<any> {
    try {
      return await this.electronAPI.getAutoTranscriptionConfig();
    } catch (error) {
      throw new Error(`Failed to get auto-transcription config: ${error instanceof Error ? error.message : String(error)}`);
    }
  }

  // Event listeners
  onRecordingStarted(callback: () => void): void {
    this.electronAPI.onRecordingStarted(callback);
  }

  onRecordingStopped(callback: (filePath: string) => void): void {
    this.electronAPI.onRecordingStopped(callback);
  }

  onRecordingDurationUpdate(callback: (duration: number) => void): void {
    this.electronAPI.onRecordingDurationUpdate(callback);
  }

  onRecordingError(callback: (error: string) => void): void {
    this.electronAPI.onRecordingError(callback);
  }

  onTranscriptionStarted(callback: (recordingId: string) => void): void {
    this.electronAPI.onTranscriptionStarted(callback);
  }

  onTranscriptionProgress(callback: (recordingId: string, progress: number) => void): void {
    this.electronAPI.onTranscriptionProgress(callback);
  }

  onTranscriptionCompleted(callback: (recordingId: string, result: TranscriptionResult) => void): void {
    this.electronAPI.onTranscriptionCompleted(callback);
  }

  onTranscriptionError(callback: (recordingId: string, error: string) => void): void {
    this.electronAPI.onTranscriptionError(callback);
  }

  // Automatic transcription workflow events
  onAutoTranscriptionQueued(callback: (progress: any) => void): void {
    this.electronAPI.onAutoTranscriptionQueued(callback);
  }

  onAutoTranscriptionStarted(callback: (recordingId: string, jobId: string) => void): void {
    this.electronAPI.onAutoTranscriptionStarted(callback);
  }

  onAutoTranscriptionProgress(callback: (recordingId: string, progress: number) => void): void {
    this.electronAPI.onAutoTranscriptionProgress(callback);
  }

  onAutoTranscriptionCompleted(callback: (recordingId: string) => void): void {
    this.electronAPI.onAutoTranscriptionCompleted(callback);
  }

  onAutoTranscriptionFailed(callback: (recordingId: string, error: string) => void): void {
    this.electronAPI.onAutoTranscriptionFailed(callback);
  }

  onAutoTranscriptionRetry(callback: (recordingId: string, error: string) => void): void {
    this.electronAPI.onAutoTranscriptionRetry(callback);
  }

  onAutoTranscriptionCancelled(callback: (recordingId: string) => void): void {
    this.electronAPI.onAutoTranscriptionCancelled(callback);
  }

  // Event management
  removeAllListeners(channel: string): void {
    this.electronAPI.removeAllListeners(channel);
  }

  removeListener(channel: string, callback: (...args: any[]) => void): void {
    this.electronAPI.removeListener(channel, callback);
  }
}

// Mock IPC Client for testing
export class MockIPCClient implements IPCClient {
  private mockData: {
    recordings: RecordingEntry[];
    isRecording: boolean;
    transcriptionJobs: Map<string, any>;
  };

  constructor() {
    this.mockData = {
      recordings: [],
      isRecording: false,
      transcriptionJobs: new Map(),
    };
  }

  // Recording operations
  async startRecording(): Promise<{ success: boolean }> {
    if (this.mockData.isRecording) {
      throw new Error('Recording already in progress');
    }
    this.mockData.isRecording = true;
    return { success: true };
  }

  async stopRecording(): Promise<string> {
    if (!this.mockData.isRecording) {
      throw new Error('No recording in progress');
    }
    this.mockData.isRecording = false;
    return '/mock/path/recording.wav';
  }

  // File operations
  async getRecordings(): Promise<RecordingEntry[]> {
    return [...this.mockData.recordings];
  }

  async getRecordingById(id: string): Promise<RecordingEntry | null> {
    return this.mockData.recordings.find(r => r.id === id) || null;
  }

  async deleteRecording(id: string): Promise<{ success: boolean }> {
    const index = this.mockData.recordings.findIndex(r => r.id === id);
    if (index === -1) {
      throw new Error('Recording not found');
    }
    this.mockData.recordings.splice(index, 1);
    return { success: true };
  }

  // Transcription operations
  async transcribeRecording(id: string, language: 'en' | 'de'): Promise<{ jobId: string; success: boolean }> {
    const recording = await this.getRecordingById(id);
    if (!recording) {
      throw new Error('Recording not found');
    }
    const jobId = `job-${Date.now()}`;
    this.mockData.transcriptionJobs.set(jobId, {
      id: jobId,
      recordingId: id,
      status: 'processing',
      progress: 0,
    });
    return { jobId, success: true };
  }

  async exportTranscript(id: string, format: 'txt' | 'json'): Promise<string> {
    const recording = await this.getRecordingById(id);
    if (!recording || !recording.transcriptFilePath) {
      throw new Error('Transcript not found');
    }
    return `/mock/path/transcript.${format}`;
  }

  async getTranscriptionJobStatus(jobId: string): Promise<any> {
    return this.mockData.transcriptionJobs.get(jobId) || null;
  }

  async cancelTranscriptionJob(jobId: string): Promise<{ cancelled: boolean }> {
    const job = this.mockData.transcriptionJobs.get(jobId);
    if (job) {
      job.status = 'cancelled';
      return { cancelled: true };
    }
    return { cancelled: false };
  }

  // Storage operations
  async getStorageStats(): Promise<{ totalRecordings: number; totalSize: number; totalDuration: number }> {
    return {
      totalRecordings: this.mockData.recordings.length,
      totalSize: this.mockData.recordings.reduce((sum, r) => sum + (r.duration * 1000), 0), // Mock size calculation
      totalDuration: this.mockData.recordings.reduce((sum, r) => sum + r.duration, 0),
    };
  }

  async checkStorageSpace(): Promise<{ isLowSpace: boolean; availableBytes: number; usedBytes: number; warningMessage?: string; recommendedCleanup?: RecordingEntry[] }> {
    return {
      isLowSpace: false,
      availableBytes: 1024 * 1024 * 1024 * 10, // 10GB
      usedBytes: 1024 * 1024 * 100, // 100MB
    };
  }

  async cleanupOldRecordings(options: { olderThanDays?: number; keepMostRecent?: number; dryRun?: boolean }): Promise<any> {
    return {
      recordingsToDelete: [],
      totalSizeToFree: 0,
    };
  }

  // Automatic transcription workflow operations (mock implementations)
  async triggerAutoTranscription(recordingId: string, recordingPath: string, language?: 'en' | 'de', priority?: number): Promise<{ jobId: string; success: boolean }> {
    const jobId = `auto-job-${Date.now()}`;
    return { jobId, success: true };
  }

  async cancelAutoTranscription(recordingId: string): Promise<{ cancelled: boolean }> {
    return { cancelled: true };
  }

  async getAutoTranscriptionStatus(recordingId: string): Promise<any> {
    return {
      recordingId,
      jobId: `auto-job-${recordingId}`,
      progress: 50,
      stage: 'processing'
    };
  }

  async getAutoTranscriptionQueueStats(): Promise<{ queuedJobs: number; activeJobs: number; isProcessing: boolean }> {
    return {
      queuedJobs: 0,
      activeJobs: 0,
      isProcessing: false
    };
  }

  async updateAutoTranscriptionConfig(config: any): Promise<any> {
    return {
      enabled: true,
      defaultLanguage: 'en',
      autoRetryOnFailure: true,
      maxRetries: 3,
      retryDelay: 5000,
      queueProcessingDelay: 1000,
      ...config
    };
  }

  async getAutoTranscriptionConfig(): Promise<any> {
    return {
      enabled: true,
      defaultLanguage: 'en',
      autoRetryOnFailure: true,
      maxRetries: 3,
      retryDelay: 5000,
      queueProcessingDelay: 1000
    };
  }

  // Event listeners (no-op for mock)
  onRecordingStarted(callback: () => void): void {}
  onRecordingStopped(callback: (filePath: string) => void): void {}
  onRecordingDurationUpdate(callback: (duration: number) => void): void {}
  onRecordingError(callback: (error: string) => void): void {}
  onTranscriptionStarted(callback: (recordingId: string) => void): void {}
  onTranscriptionProgress(callback: (recordingId: string, progress: number) => void): void {}
  onTranscriptionCompleted(callback: (recordingId: string, result: TranscriptionResult) => void): void {}
  onTranscriptionError(callback: (recordingId: string, error: string) => void): void {}
  
  // Automatic transcription workflow events (no-op for mock)
  onAutoTranscriptionQueued(callback: (progress: any) => void): void {}
  onAutoTranscriptionStarted(callback: (recordingId: string, jobId: string) => void): void {}
  onAutoTranscriptionProgress(callback: (recordingId: string, progress: number) => void): void {}
  onAutoTranscriptionCompleted(callback: (recordingId: string) => void): void {}
  onAutoTranscriptionFailed(callback: (recordingId: string, error: string) => void): void {}
  onAutoTranscriptionRetry(callback: (recordingId: string, error: string) => void): void {}
  onAutoTranscriptionCancelled(callback: (recordingId: string) => void): void {}
  
  removeAllListeners(channel: string): void {}
  removeListener(channel: string, callback: (...args: any[]) => void): void {}

  // Mock-specific methods for testing
  addMockRecording(recording: RecordingEntry): void {
    this.mockData.recordings.push(recording);
  }

  clearMockData(): void {
    this.mockData.recordings = [];
    this.mockData.isRecording = false;
    this.mockData.transcriptionJobs.clear();
  }
}

// Factory function to create the appropriate IPC client
export function createIPCClient(): IPCClient {
  // Check if we're in an Electron environment
  if (typeof window !== 'undefined' && window.electronAPI) {
    return new ElectronIPCClient();
  }
  
  // Fallback to mock client for testing or non-Electron environments
  return new MockIPCClient();
}

// Export singleton instance
export const ipcClient = createIPCClient();