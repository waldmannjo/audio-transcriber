// Core data interfaces based on the design document

// Enums for recording states and transcription languages
export enum RecordingState {
  IDLE = 'idle',
  RECORDING = 'recording',
  STOPPING = 'stopping',
  PROCESSING = 'processing',
  ERROR = 'error'
}

export enum TranscriptionLanguage {
  ENGLISH = 'en',
  GERMAN = 'de'
}

export enum TranscriptionStatus {
  PENDING = 'pending',
  PROCESSING = 'processing',
  COMPLETED = 'completed',
  FAILED = 'failed'
}

export enum ExportFormat {
  TXT = 'txt',
  JSON = 'json'
}

export interface RecordingEntry {
  id: string;
  timestamp: Date;
  duration: number;
  audioFilePath: string;
  transcriptFilePath?: string;
  language?: TranscriptionLanguage;
  title?: string;
}

export interface TranscriptionResult {
  text: string;
  confidence: number;
  language: string;
  segments: TranscriptionSegment[];
}

export interface TranscriptionSegment {
  start: number;
  end: number;
  text: string;
  confidence: number;
}

export interface RecordingMetadata {
  id: string;
  timestamp: string;
  duration: number;
  sampleRate: number;
  channels: number;
  bitDepth: number;
  fileSize: number;
  transcriptionLanguage?: TranscriptionLanguage;
  transcriptionStatus: TranscriptionStatus;
  title?: string;
  tags?: string[];
}

export interface TranscriptData {
  recordingId: string;
  language: string;
  model: string;
  confidence: number;
  processingTime: number;
  fullText: string;
  segments: TranscriptionSegment[];
  createdAt: string;
  editedAt?: string;
}

// IPC Event interfaces
export interface MainToRendererEvents {
  'recording-started': () => void;
  'recording-stopped': (filePath: string) => void;
  'recording-duration-update': (duration: number) => void;
  'transcription-started': (recordingId: string) => void;
  'transcription-progress': (recordingId: string, progress: number) => void;
  'transcription-completed': (recordingId: string, result: TranscriptionResult) => void;
  'transcription-error': (recordingId: string, error: string) => void;
}

export interface RendererToMainEvents {
  'start-recording': () => void;
  'stop-recording': () => void;
  'get-recordings': () => void;
  'delete-recording': (id: string) => void;
  'transcribe-recording': (id: string, language: TranscriptionLanguage) => void;
  'export-transcript': (id: string, format: ExportFormat) => void;
}

// Application state interfaces
export interface AppState {
  recordingState: RecordingState;
  currentRecordingDuration: number;
  recordings: RecordingEntry[];
  isTranscribing: boolean;
  transcriptionProgress: { [recordingId: string]: number };
}

// Error types
export interface AppError {
  code: string;
  message: string;
  details?: any;
  timestamp: Date;
}

export type ErrorCode = 
  | 'PERMISSION_DENIED'
  | 'DEVICE_NOT_AVAILABLE'
  | 'RECORDING_FAILED'
  | 'TRANSCRIPTION_FAILED'
  | 'FILE_OPERATION_FAILED'
  | 'UNKNOWN_ERROR';