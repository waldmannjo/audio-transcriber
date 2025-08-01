// AudioCaptureManager service for system audio capture
// Uses Web Audio API with getDisplayMedia() for system audio capture

import { RecordingState } from '../types/interfaces';
import { PermissionManager, createPermissionManager, PermissionInfo } from './PermissionManager';

export interface AudioCaptureManager {
  startRecording(): Promise<void>;
  stopRecording(): Promise<string>; // Returns file path
  isRecording(): boolean;
  getCurrentDuration(): number;
  onRecordingStateChange(callback: (isRecording: boolean) => void): void;
  onDeviceChange(callback: (deviceId?: string) => void): void;
  onError(callback: (error: Error) => void): void;
  onPermissionChange(callback: (permissions: PermissionInfo[]) => void): void;
  recoverFromError(): Promise<void>;
  checkPermissions(): Promise<PermissionInfo[]>;
  requestPermissions(): Promise<boolean>;
  canRecord(): Promise<boolean>;
}

export class AudioCaptureManagerImpl implements AudioCaptureManager {
  private mediaRecorder: MediaRecorder | null = null;
  private audioStream: MediaStream | null = null;
  private recordedChunks: Blob[] = [];
  private startTime: number = 0;
  private lastRecordedDuration: number = 0;
  private recordingState: RecordingState = RecordingState.IDLE;
  private stateChangeCallbacks: ((isRecording: boolean) => void)[] = [];
  private deviceChangeCallbacks: ((deviceId?: string) => void)[] = [];
  private errorCallbacks: ((error: Error) => void)[] = [];
  private permissionChangeCallbacks: ((permissions: PermissionInfo[]) => void)[] = [];
  private durationInterval: NodeJS.Timeout | null = null;
  private lastError: Error | null = null;
  private deviceMonitor: NodeJS.Timeout | null = null;
  private permissionManager: PermissionManager;

  constructor() {
    this.handleDataAvailable = this.handleDataAvailable.bind(this);
    this.handleRecordingStop = this.handleRecordingStop.bind(this);
    this.permissionManager = createPermissionManager();
    this.setupDeviceMonitoring();
    this.setupPermissionMonitoring();
  }

  async startRecording(): Promise<void> {
    console.log(`AudioCaptureManager: startRecording called. Current state: ${this.recordingState}`);
    
    if (this.recordingState === RecordingState.RECORDING) {
      throw new Error('Recording is already in progress');
    }

    // Check permissions before starting recording
    const canRecord = await this.permissionManager.canRecord();
    if (!canRecord) {
      const permissions = await this.permissionManager.checkPermissions();
      const deniedPermissions = permissions.filter(p => p.status === 'denied');
      if (deniedPermissions.length > 0) {
        const errorMessage = `Recording cannot start due to denied permissions: ${deniedPermissions.map(p => p.type).join(', ')}`;
        throw new Error(errorMessage);
      }
      
      // Try to request permissions
      const granted = await this.permissionManager.requestPermissions();
      if (!granted) {
        throw new Error('Required permissions were not granted for recording');
      }
    }

    try {
      this.recordingState = RecordingState.RECORDING;
      this.notifyStateChange(true);

      // Request system audio capture using getDisplayMedia
      // Note: This captures screen with audio, we'll extract just the audio
      this.audioStream = await navigator.mediaDevices.getDisplayMedia({
        video: false,
        audio: {
          echoCancellation: false,
          noiseSuppression: false,
          autoGainControl: false,
          sampleRate: 44100,
          channelCount: 2
        }
      });

      // Check if audio track is available
      const audioTracks = this.audioStream.getAudioTracks();
      if (audioTracks.length === 0) {
        throw new Error('No audio track available in the captured stream');
      }

      // Create MediaRecorder with the audio stream
      const options: MediaRecorderOptions = {
        mimeType: this.getSupportedMimeType(),
        audioBitsPerSecond: 128000
      };

      this.mediaRecorder = new MediaRecorder(this.audioStream, options);
      this.recordedChunks = [];

      // Set up event listeners
      this.mediaRecorder.addEventListener('dataavailable', this.handleDataAvailable);
      this.mediaRecorder.addEventListener('stop', this.handleRecordingStop);

      // Handle stream ending (user stops sharing)
      this.audioStream.getAudioTracks()[0].addEventListener('ended', () => {
        this.handleStreamEnded();
      });

      // Start recording
      this.mediaRecorder.start(1000); // Collect data every second
      this.startTime = Date.now();
      this.lastRecordedDuration = 0; // Reset duration for new recording

      // Start duration tracking
      this.startDurationTracking();

    } catch (error) {
      this.lastError = error as Error;
      this.recordingState = RecordingState.ERROR;
      this.notifyStateChange(false);
      this.notifyError(error as Error);
      this.cleanup();
      throw new Error(`Failed to start recording: ${error.message}`);
    }
  }

  async stopRecording(): Promise<string> {
    if (this.recordingState !== RecordingState.RECORDING) {
      throw new Error('No recording in progress');
    }

    return new Promise((resolve, reject) => {
      if (!this.mediaRecorder) {
        reject(new Error('MediaRecorder not available'));
        return;
      }

      this.recordingState = RecordingState.STOPPING;
      
      // Save the final duration before stopping
      if (this.startTime > 0) {
        this.lastRecordedDuration = Math.floor((Date.now() - this.startTime) / 1000);
      }
      
      // Immediately notify that recording is no longer active
      this.notifyStateChange(false);

      // Set up one-time listener for the stop event
      const handleStop = () => {
        this.mediaRecorder?.removeEventListener('stop', handleStop);
        
        if (this.recordedChunks.length === 0) {
          reject(new Error('No audio data recorded'));
          return;
        }

        try {
          // Create blob from recorded chunks
          const audioBlob = new Blob(this.recordedChunks, { 
            type: this.getSupportedMimeType() 
          });

          // Generate file path (timestamp-based)
          const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
          const filePath = `recording-${timestamp}.webm`;

          // Convert blob to base64 for now (in real implementation, this would be saved to file system)
          const reader = new FileReader();
          reader.onload = () => {
            console.log('AudioCaptureManager: FileReader finished, changing state to IDLE');
            this.recordingState = RecordingState.IDLE;
            // Don't call notifyStateChange here since we already called it when stopping
            this.cleanup();
            resolve(filePath);
          };
          reader.onerror = () => {
            reject(new Error('Failed to process recorded audio'));
          };
          reader.readAsDataURL(audioBlob);

        } catch (error) {
          this.lastError = error as Error;
          this.recordingState = RecordingState.ERROR;
          this.notifyStateChange(false);
          this.notifyError(error as Error);
          this.cleanup();
          reject(new Error(`Failed to process recording: ${error.message}`));
        }
      };

      this.mediaRecorder.addEventListener('stop', handleStop);
      this.mediaRecorder.stop();
    });
  }

  isRecording(): boolean {
    return this.recordingState === RecordingState.RECORDING;
  }

  getCurrentDuration(): number {
    if (this.recordingState === RecordingState.RECORDING && this.startTime > 0) {
      return Math.floor((Date.now() - this.startTime) / 1000);
    }
    // Return the last recorded duration when not actively recording
    return this.lastRecordedDuration;
  }

  onRecordingStateChange(callback: (isRecording: boolean) => void): void {
    console.log(`AudioCaptureManager: Adding state change callback. Total callbacks: ${this.stateChangeCallbacks.length + 1}`);
    this.stateChangeCallbacks.push(callback);
  }

  onDeviceChange(callback: (deviceId?: string) => void): void {
    this.deviceChangeCallbacks.push(callback);
  }

  onError(callback: (error: Error) => void): void {
    this.errorCallbacks.push(callback);
  }

  onPermissionChange(callback: (permissions: PermissionInfo[]) => void): void {
    this.permissionChangeCallbacks.push(callback);
  }

  async checkPermissions(): Promise<PermissionInfo[]> {
    return this.permissionManager.checkPermissions();
  }

  async requestPermissions(): Promise<boolean> {
    return this.permissionManager.requestPermissions();
  }

  async canRecord(): Promise<boolean> {
    return this.permissionManager.canRecord();
  }

  async recoverFromError(): Promise<void> {
    if (this.recordingState !== RecordingState.ERROR) {
      return;
    }

    try {
      // Clean up any existing resources
      this.cleanup();
      
      // Reset state
      this.recordingState = RecordingState.IDLE;
      this.lastError = null;
      
      // Notify state change
      this.notifyStateChange(false);
      
    } catch (error) {
      throw new Error(`Error recovery failed: ${error.message}`);
    }
  }

  private handleDataAvailable(event: BlobEvent): void {
    if (event.data && event.data.size > 0) {
      this.recordedChunks.push(event.data);
    }
  }

  private handleRecordingStop(): void {
    // This is handled in the stopRecording method
  }

  private handleStreamEnded(): void {
    // Stream ended unexpectedly (user stopped sharing)
    if (this.recordingState === RecordingState.RECORDING) {
      const error = new Error('Audio stream ended unexpectedly');
      this.lastError = error;
      this.recordingState = RecordingState.ERROR;
      this.notifyStateChange(false);
      this.notifyError(error);
      this.cleanup();
    }
  }

  private notifyStateChange(isRecording: boolean): void {
    console.log(`AudioCaptureManager: Notifying state change - isRecording: ${isRecording}, current state: ${this.recordingState}`);
    this.stateChangeCallbacks.forEach(callback => {
      try {
        callback(isRecording);
      } catch (error) {
        console.error('Error in recording state change callback:', error);
      }
    });
  }

  private startDurationTracking(): void {
    this.durationInterval = setInterval(() => {
      if (this.recordingState === RecordingState.RECORDING) {
        // Duration updates are handled by getCurrentDuration()
        // This interval ensures regular updates for UI
      }
    }, 1000);
  }

  private stopDurationTracking(): void {
    if (this.durationInterval) {
      clearInterval(this.durationInterval);
      this.durationInterval = null;
    }
  }

  private cleanup(): void {
    this.stopDurationTracking();
    this.stopDeviceMonitoring();

    if (this.audioStream) {
      this.audioStream.getTracks().forEach(track => track.stop());
      this.audioStream = null;
    }

    if (this.mediaRecorder) {
      this.mediaRecorder.removeEventListener('dataavailable', this.handleDataAvailable);
      this.mediaRecorder.removeEventListener('stop', this.handleRecordingStop);
      this.mediaRecorder = null;
    }

    this.recordedChunks = [];
    this.startTime = 0;
  }

  private getSupportedMimeType(): string {
    // Check for supported MIME types in order of preference
    const mimeTypes = [
      'audio/webm;codecs=opus',
      'audio/webm',
      'audio/mp4',
      'audio/ogg;codecs=opus',
      'audio/ogg'
    ];

    for (const mimeType of mimeTypes) {
      if (MediaRecorder.isTypeSupported(mimeType)) {
        return mimeType;
      }
    }

    // Fallback to default
    return 'audio/webm';
  }

  private setupDeviceMonitoring(): void {
    // Monitor for device changes every 5 seconds
    this.deviceMonitor = setInterval(async () => {
      try {
        if (this.recordingState === RecordingState.RECORDING && this.audioStream) {
          // Check if audio tracks are still active
          const audioTracks = this.audioStream.getAudioTracks();
          const hasActiveTracks = audioTracks.some(track => track.readyState === 'live');
          
          if (!hasActiveTracks) {
            this.notifyDeviceChange();
          }
        }
      } catch (error) {
        console.error('Device monitoring error:', error);
      }
    }, 5000);
  }

  private stopDeviceMonitoring(): void {
    if (this.deviceMonitor) {
      clearInterval(this.deviceMonitor);
      this.deviceMonitor = null;
    }
  }

  private notifyDeviceChange(deviceId?: string): void {
    this.deviceChangeCallbacks.forEach(callback => {
      try {
        callback(deviceId);
      } catch (error) {
        console.error('Error in device change callback:', error);
      }
    });
  }

  private notifyError(error: Error): void {
    this.errorCallbacks.forEach(callback => {
      try {
        callback(error);
      } catch (callbackError) {
        console.error('Error in error callback:', callbackError);
      }
    });
  }

  private setupPermissionMonitoring(): void {
    this.permissionManager.onPermissionChange((permissions) => {
      this.notifyPermissionChange(permissions);
      
      // If recording and permissions are revoked, stop recording
      if (this.recordingState === RecordingState.RECORDING) {
        const hasRequiredPermissions = permissions.every(p => p.status === 'granted');
        if (!hasRequiredPermissions) {
          const error = new Error('Recording stopped due to permission changes');
          this.lastError = error;
          this.recordingState = RecordingState.ERROR;
          this.notifyStateChange(false);
          this.notifyError(error);
          this.cleanup();
        }
      }
    });
  }

  private notifyPermissionChange(permissions: PermissionInfo[]): void {
    this.permissionChangeCallbacks.forEach(callback => {
      try {
        callback(permissions);
      } catch (error) {
        console.error('Error in permission change callback:', error);
      }
    });
  }

  // Cleanup method for proper disposal
  dispose(): void {
    if (this.recordingState === RecordingState.RECORDING) {
      this.stopRecording().catch(console.error);
    }
    this.cleanup();
    this.permissionManager.dispose();
    this.stateChangeCallbacks = [];
    this.deviceChangeCallbacks = [];
    this.errorCallbacks = [];
    this.permissionChangeCallbacks = [];
  }
}

// Factory function for creating AudioCaptureManager instances
export const createAudioCaptureManager = (): AudioCaptureManager => {
  return new AudioCaptureManagerImpl();
};