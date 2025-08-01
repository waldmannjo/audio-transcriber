declare const MAIN_WINDOW_WEBPACK_ENTRY: string;
declare const MAIN_WINDOW_PRELOAD_WEBPACK_ENTRY: string;

// Import types for global use
import { TranscriptionResult, TranscriptionLanguage, ExportFormat } from './interfaces';

// Extend the global Window interface with Electron API
declare global {
  interface Window {
    electronAPI: {
      // Recording operations
      startRecording: () => Promise<void>;
      stopRecording: () => Promise<string>;
      
      // File operations
      getRecordings: () => Promise<any[]>;
      deleteRecording: (id: string) => Promise<void>;
      
      // Transcription operations
      transcribeRecording: (id: string, language: TranscriptionLanguage) => Promise<void>;
      exportTranscript: (id: string, format: ExportFormat) => Promise<string>;
      
      // Event listeners
      onRecordingStarted: (callback: () => void) => void;
      onRecordingStopped: (callback: (filePath: string) => void) => void;
      onRecordingDurationUpdate: (callback: (duration: number) => void) => void;
      onTranscriptionStarted: (callback: (recordingId: string) => void) => void;
      onTranscriptionProgress: (callback: (recordingId: string, progress: number) => void) => void;
      onTranscriptionCompleted: (callback: (recordingId: string, result: TranscriptionResult) => void) => void;
      onTranscriptionError: (callback: (recordingId: string, error: string) => void) => void;
      
      // Utility
      removeAllListeners: (channel: string) => void;
    };
  }
}