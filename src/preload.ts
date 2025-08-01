import { contextBridge, ipcRenderer } from 'electron';

console.log('Preload script loading...');

try {
  // Expose protected methods that allow the renderer process to use
  // the ipcRenderer without exposing the entire object
  contextBridge.exposeInMainWorld('electronAPI', {
  // Recording operations
  startRecording: () => ipcRenderer.invoke('start-recording'),
  stopRecording: () => ipcRenderer.invoke('stop-recording'),
  
  // File operations
  getRecordings: () => ipcRenderer.invoke('get-recordings'),
  getRecordingById: (id: string) => ipcRenderer.invoke('get-recording-by-id', id),
  deleteRecording: (id: string) => ipcRenderer.invoke('delete-recording', id),
  
  // Transcription operations
  transcribeRecording: (id: string, language: 'en' | 'de') => 
    ipcRenderer.invoke('transcribe-recording', id, language),
  exportTranscript: (id: string, format: 'txt' | 'json') => 
    ipcRenderer.invoke('export-transcript', id, format),
  getTranscriptionJobStatus: (jobId: string) => 
    ipcRenderer.invoke('get-transcription-job-status', jobId),
  cancelTranscriptionJob: (jobId: string) => 
    ipcRenderer.invoke('cancel-transcription-job', jobId),
  
  // Storage operations
  getStorageStats: () => ipcRenderer.invoke('get-storage-stats'),
  checkStorageSpace: () => ipcRenderer.invoke('check-storage-space'),
  cleanupOldRecordings: (options: { olderThanDays?: number; keepMostRecent?: number; dryRun?: boolean }) => 
    ipcRenderer.invoke('cleanup-old-recordings', options),
  
  // Automatic transcription workflow operations
  triggerAutoTranscription: (recordingId: string, recordingPath: string, language?: 'en' | 'de', priority?: number) => 
    ipcRenderer.invoke('trigger-auto-transcription', recordingId, recordingPath, language, priority),
  cancelAutoTranscription: (recordingId: string) => 
    ipcRenderer.invoke('cancel-auto-transcription', recordingId),
  getAutoTranscriptionStatus: (recordingId: string) => 
    ipcRenderer.invoke('get-auto-transcription-status', recordingId),
  getAutoTranscriptionQueueStats: () => 
    ipcRenderer.invoke('get-auto-transcription-queue-stats'),
  updateAutoTranscriptionConfig: (config: any) => 
    ipcRenderer.invoke('update-auto-transcription-config', config),
  getAutoTranscriptionConfig: () => 
    ipcRenderer.invoke('get-auto-transcription-config'),
  
  // Event listeners for real-time updates
  onRecordingStarted: (callback: () => void) => 
    ipcRenderer.on('recording-started', callback),
  onRecordingStopped: (callback: (filePath: string) => void) => 
    ipcRenderer.on('recording-stopped', (_, filePath) => callback(filePath)),
  onRecordingDurationUpdate: (callback: (duration: number) => void) => 
    ipcRenderer.on('recording-duration-update', (_, duration) => callback(duration)),
  onRecordingError: (callback: (error: string) => void) => 
    ipcRenderer.on('recording-error', (_, error) => callback(error)),
  
  // Transcription event listeners
  onTranscriptionStarted: (callback: (recordingId: string) => void) => 
    ipcRenderer.on('transcription-started', (_, recordingId) => callback(recordingId)),
  onTranscriptionProgress: (callback: (recordingId: string, progress: number) => void) => 
    ipcRenderer.on('transcription-progress', (_, recordingId, progress) => callback(recordingId, progress)),
  onTranscriptionCompleted: (callback: (recordingId: string, result: any) => void) => 
    ipcRenderer.on('transcription-completed', (_, recordingId, result) => callback(recordingId, result)),
  onTranscriptionError: (callback: (recordingId: string, error: string) => void) => 
    ipcRenderer.on('transcription-error', (_, recordingId, error) => callback(recordingId, error)),
  
  // Automatic transcription workflow event listeners
  onAutoTranscriptionQueued: (callback: (progress: any) => void) => 
    ipcRenderer.on('auto-transcription-queued', (_, progress) => callback(progress)),
  onAutoTranscriptionStarted: (callback: (recordingId: string, jobId: string) => void) => 
    ipcRenderer.on('auto-transcription-started', (_, recordingId, jobId) => callback(recordingId, jobId)),
  onAutoTranscriptionProgress: (callback: (recordingId: string, progress: number) => void) => 
    ipcRenderer.on('auto-transcription-progress', (_, recordingId, progress) => callback(recordingId, progress)),
  onAutoTranscriptionCompleted: (callback: (recordingId: string) => void) => 
    ipcRenderer.on('auto-transcription-completed', (_, recordingId) => callback(recordingId)),
  onAutoTranscriptionFailed: (callback: (recordingId: string, error: string) => void) => 
    ipcRenderer.on('auto-transcription-failed', (_, recordingId, error) => callback(recordingId, error)),
  onAutoTranscriptionRetry: (callback: (recordingId: string, error: string) => void) => 
    ipcRenderer.on('auto-transcription-retry', (_, recordingId, error) => callback(recordingId, error)),
  onAutoTranscriptionCancelled: (callback: (recordingId: string) => void) => 
    ipcRenderer.on('auto-transcription-cancelled', (_, recordingId) => callback(recordingId)),
  
  // Utility methods for event management
  removeAllListeners: (channel: string) => ipcRenderer.removeAllListeners(channel),
  removeListener: (channel: string, callback: (...args: any[]) => void) => 
    ipcRenderer.removeListener(channel, callback),
  });

  console.log('Preload script: electronAPI exposed successfully');
} catch (error) {
  console.error('Preload script error:', error);
}

// Type definitions for the exposed API
declare global {
  interface Window {
    electronAPI: {
      // Recording operations
      startRecording: () => Promise<{ success: boolean }>;
      stopRecording: () => Promise<string>;
      
      // File operations
      getRecordings: () => Promise<any[]>;
      getRecordingById: (id: string) => Promise<any>;
      deleteRecording: (id: string) => Promise<{ success: boolean }>;
      
      // Transcription operations
      transcribeRecording: (id: string, language: 'en' | 'de') => Promise<{ jobId: string; success: boolean }>;
      exportTranscript: (id: string, format: 'txt' | 'json') => Promise<string>;
      getTranscriptionJobStatus: (jobId: string) => Promise<any>;
      cancelTranscriptionJob: (jobId: string) => Promise<{ cancelled: boolean }>;
      
      // Storage operations
      getStorageStats: () => Promise<{ totalRecordings: number; totalSize: number; totalDuration: number }>;
      checkStorageSpace: () => Promise<{ isLowSpace: boolean; availableBytes: number; usedBytes: number; warningMessage?: string; recommendedCleanup?: any[] }>;
      cleanupOldRecordings: (options: { olderThanDays?: number; keepMostRecent?: number; dryRun?: boolean }) => Promise<any>;
      
      // Automatic transcription workflow operations
      triggerAutoTranscription: (recordingId: string, recordingPath: string, language?: 'en' | 'de', priority?: number) => Promise<{ jobId: string; success: boolean }>;
      cancelAutoTranscription: (recordingId: string) => Promise<{ cancelled: boolean }>;
      getAutoTranscriptionStatus: (recordingId: string) => Promise<any>;
      getAutoTranscriptionQueueStats: () => Promise<{ queuedJobs: number; activeJobs: number; isProcessing: boolean }>;
      updateAutoTranscriptionConfig: (config: any) => Promise<any>;
      getAutoTranscriptionConfig: () => Promise<any>;
      
      // Event listeners
      onRecordingStarted: (callback: () => void) => void;
      onRecordingStopped: (callback: (filePath: string) => void) => void;
      onRecordingDurationUpdate: (callback: (duration: number) => void) => void;
      onRecordingError: (callback: (error: string) => void) => void;
      onTranscriptionStarted: (callback: (recordingId: string) => void) => void;
      onTranscriptionProgress: (callback: (recordingId: string, progress: number) => void) => void;
      onTranscriptionCompleted: (callback: (recordingId: string, result: any) => void) => void;
      onTranscriptionError: (callback: (recordingId: string, error: string) => void) => void;
      
      // Automatic transcription workflow event listeners
      onAutoTranscriptionQueued: (callback: (progress: any) => void) => void;
      onAutoTranscriptionStarted: (callback: (recordingId: string, jobId: string) => void) => void;
      onAutoTranscriptionProgress: (callback: (recordingId: string, progress: number) => void) => void;
      onAutoTranscriptionCompleted: (callback: (recordingId: string) => void) => void;
      onAutoTranscriptionFailed: (callback: (recordingId: string, error: string) => void) => void;
      onAutoTranscriptionRetry: (callback: (recordingId: string, error: string) => void) => void;
      onAutoTranscriptionCancelled: (callback: (recordingId: string) => void) => void;
      
      // Event management
      removeAllListeners: (channel: string) => void;
      removeListener: (channel: string, callback: (...args: any[]) => void) => void;
    };
  }
}