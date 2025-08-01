// Export all interfaces and types
export * from './interfaces';

// Export validation functions and error class
export * from './validation';

// Re-export commonly used types for convenience
export type {
  RecordingMetadata,
  TranscriptData,
  TranscriptionResult,
  TranscriptionSegment,
  RecordingEntry,
  AppState,
  AppError,
  MainToRendererEvents,
  RendererToMainEvents
} from './interfaces';

export {
  RecordingState,
  TranscriptionLanguage,
  TranscriptionStatus,
  ExportFormat
} from './interfaces';