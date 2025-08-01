// RecordingController service for managing recording state and controls
// Provides high-level recording management with state validation and duration tracking

import { RecordingState } from '../types/interfaces';
import { AudioCaptureManager, createAudioCaptureManager } from './AudioCaptureManager';

export interface RecordingController {
  startRecording(): Promise<void>;
  stopRecording(): Promise<string>;
  isRecording(): boolean;
  getCurrentDuration(): number;
  getRecordingState(): RecordingState;
  onStateChange(callback: (state: RecordingState, duration?: number) => void): void;
  onDurationUpdate(callback: (duration: number) => void): void;
  dispose(): void;
}

export class RecordingControllerImpl implements RecordingController {
  private audioManager: AudioCaptureManager;
  private recordingState: RecordingState = RecordingState.IDLE;
  private stateChangeCallbacks: ((state: RecordingState, duration?: number) => void)[] = [];
  private durationUpdateCallbacks: ((duration: number) => void)[] = [];
  private durationUpdateInterval: NodeJS.Timeout | null = null;
  private lastDuration: number = 0;

  constructor(audioManager?: AudioCaptureManager) {
    this.audioManager = audioManager || createAudioCaptureManager();
    this.setupAudioManagerCallbacks();
  }

  async startRecording(): Promise<void> {
    // Validate state before starting
    if (this.recordingState === RecordingState.RECORDING) {
      throw new Error('Recording is already in progress');
    }

    if (this.recordingState === RecordingState.STOPPING) {
      throw new Error('Cannot start recording while stopping current recording');
    }

    if (this.recordingState === RecordingState.PROCESSING) {
      throw new Error('Cannot start recording while processing previous recording');
    }

    try {
      this.updateState(RecordingState.RECORDING);
      await this.audioManager.startRecording();
      this.startDurationTracking();
    } catch (error) {
      this.updateState(RecordingState.ERROR);
      throw error;
    }
  }

  async stopRecording(): Promise<string> {
    // Validate state before stopping
    if (this.recordingState !== RecordingState.RECORDING) {
      throw new Error('No recording in progress');
    }

    try {
      this.updateState(RecordingState.STOPPING);
      this.stopDurationTracking();
      
      const filePath = await this.audioManager.stopRecording();
      
      this.updateState(RecordingState.IDLE);
      this.lastDuration = 0;
      
      return filePath;
    } catch (error) {
      this.updateState(RecordingState.ERROR);
      throw error;
    }
  }

  isRecording(): boolean {
    return this.recordingState === RecordingState.RECORDING;
  }

  getCurrentDuration(): number {
    if (this.recordingState === RecordingState.RECORDING) {
      return this.audioManager.getCurrentDuration();
    }
    return this.lastDuration;
  }

  getRecordingState(): RecordingState {
    return this.recordingState;
  }

  onStateChange(callback: (state: RecordingState, duration?: number) => void): void {
    this.stateChangeCallbacks.push(callback);
  }

  onDurationUpdate(callback: (duration: number) => void): void {
    this.durationUpdateCallbacks.push(callback);
  }

  dispose(): void {
    this.stopDurationTracking();
    this.audioManager.dispose();
    this.stateChangeCallbacks = [];
    this.durationUpdateCallbacks = [];
  }

  private setupAudioManagerCallbacks(): void {
    this.audioManager.onRecordingStateChange((isRecording: boolean) => {
      if (!isRecording && this.recordingState === RecordingState.RECORDING) {
        // Audio manager stopped unexpectedly (e.g., stream ended)
        this.updateState(RecordingState.ERROR);
        this.stopDurationTracking();
      }
    });
  }

  private updateState(newState: RecordingState): void {
    const previousState = this.recordingState;
    this.recordingState = newState;

    // Notify state change callbacks
    this.stateChangeCallbacks.forEach(callback => {
      try {
        callback(newState, this.getCurrentDuration());
      } catch (error) {
        console.error('Error in recording state change callback:', error);
      }
    });

    // Log state transitions for debugging
    console.debug(`Recording state changed: ${previousState} -> ${newState}`);
  }

  private startDurationTracking(): void {
    this.stopDurationTracking(); // Ensure no duplicate intervals

    this.durationUpdateInterval = setInterval(() => {
      if (this.recordingState === RecordingState.RECORDING) {
        const currentDuration = this.audioManager.getCurrentDuration();
        
        // Only notify if duration has changed
        if (currentDuration !== this.lastDuration) {
          this.lastDuration = currentDuration;
          this.notifyDurationUpdate(currentDuration);
        }
      }
    }, 1000); // Update every second
  }

  private stopDurationTracking(): void {
    if (this.durationUpdateInterval) {
      clearInterval(this.durationUpdateInterval);
      this.durationUpdateInterval = null;
    }
  }

  private notifyDurationUpdate(duration: number): void {
    this.durationUpdateCallbacks.forEach(callback => {
      try {
        callback(duration);
      } catch (error) {
        console.error('Error in duration update callback:', error);
      }
    });
  }

  // Utility methods for state validation
  canStartRecording(): boolean {
    return this.recordingState === RecordingState.IDLE || this.recordingState === RecordingState.ERROR;
  }

  canStopRecording(): boolean {
    return this.recordingState === RecordingState.RECORDING;
  }

  isInErrorState(): boolean {
    return this.recordingState === RecordingState.ERROR;
  }

  // Method to reset from error state
  resetFromError(): void {
    if (this.recordingState === RecordingState.ERROR) {
      this.updateState(RecordingState.IDLE);
      this.lastDuration = 0;
    }
  }
}

// Factory function for creating RecordingController instances
export const createRecordingController = (audioManager?: AudioCaptureManager): RecordingController => {
  return new RecordingControllerImpl(audioManager);
};