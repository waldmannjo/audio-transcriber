// Example usage of data models and validation functions

import {
  RecordingMetadata,
  TranscriptData,
  TranscriptionResult,
  RecordingEntry,
  RecordingState,
  TranscriptionLanguage,
  TranscriptionStatus,
  ExportFormat,
  validateRecordingMetadata,
  validateTranscriptData,
  validateTranscriptionResult,
  validateRecordingEntry,
  ValidationError
} from './index';

// Example: Creating and validating RecordingMetadata
export const createExampleRecordingMetadata = (): RecordingMetadata => {
  const metadata = {
    id: 'recording-2024-01-15-143025',
    timestamp: new Date().toISOString(),
    duration: 125.7,
    sampleRate: 44100,
    channels: 2,
    bitDepth: 16,
    fileSize: 2048000,
    transcriptionStatus: TranscriptionStatus.PENDING,
    transcriptionLanguage: TranscriptionLanguage.ENGLISH,
    title: 'Team Meeting - Project Planning',
    tags: ['meeting', 'planning', 'team']
  };

  try {
    return validateRecordingMetadata(metadata);
  } catch (error) {
    if (error instanceof ValidationError) {
      console.error(`Validation failed for field ${error.field}: ${error.message}`);
    }
    throw error;
  }
};

// Example: Creating and validating TranscriptionResult
export const createExampleTranscriptionResult = (): TranscriptionResult => {
  const result = {
    text: 'Hello everyone, welcome to our weekly team meeting. Today we will discuss the project timeline and upcoming milestones.',
    confidence: 0.92,
    language: 'en',
    segments: [
      {
        start: 0.0,
        end: 2.5,
        text: 'Hello everyone,',
        confidence: 0.95
      },
      {
        start: 2.5,
        end: 6.2,
        text: 'welcome to our weekly team meeting.',
        confidence: 0.91
      },
      {
        start: 6.2,
        end: 12.8,
        text: 'Today we will discuss the project timeline and upcoming milestones.',
        confidence: 0.89
      }
    ]
  };

  try {
    return validateTranscriptionResult(result);
  } catch (error) {
    if (error instanceof ValidationError) {
      console.error(`Validation failed: ${error.message}`);
    }
    throw error;
  }
};

// Example: Creating and validating TranscriptData
export const createExampleTranscriptData = (): TranscriptData => {
  const transcriptData = {
    recordingId: 'recording-2024-01-15-143025',
    language: 'en',
    model: 'whisper-base.en',
    confidence: 0.88,
    processingTime: 45.2,
    fullText: 'Hello everyone, welcome to our weekly team meeting. Today we will discuss the project timeline and upcoming milestones.',
    segments: [
      {
        start: 0.0,
        end: 2.5,
        text: 'Hello everyone,',
        confidence: 0.95
      },
      {
        start: 2.5,
        end: 6.2,
        text: 'welcome to our weekly team meeting.',
        confidence: 0.91
      }
    ],
    createdAt: new Date().toISOString(),
    editedAt: undefined
  };

  try {
    return validateTranscriptData(transcriptData);
  } catch (error) {
    if (error instanceof ValidationError) {
      console.error(`Validation failed: ${error.message}`);
    }
    throw error;
  }
};

// Example: Creating and validating RecordingEntry
export const createExampleRecordingEntry = (): RecordingEntry => {
  const entry = {
    id: 'recording-2024-01-15-143025',
    timestamp: new Date('2024-01-15T14:30:25.000Z'),
    duration: 125.7,
    audioFilePath: '/recordings/2024-01-15_14-30-25/audio.wav',
    transcriptFilePath: '/recordings/2024-01-15_14-30-25/transcript.json',
    language: TranscriptionLanguage.ENGLISH,
    title: 'Team Meeting - Project Planning'
  };

  try {
    return validateRecordingEntry(entry);
  } catch (error) {
    if (error instanceof ValidationError) {
      console.error(`Validation failed: ${error.message}`);
    }
    throw error;
  }
};

// Example: Working with enums
export const demonstrateEnumUsage = () => {
  // Recording states
  console.log('Recording States:', Object.values(RecordingState));
  
  // Transcription languages
  console.log('Supported Languages:', Object.values(TranscriptionLanguage));
  
  // Transcription statuses
  console.log('Transcription Statuses:', Object.values(TranscriptionStatus));
  
  // Export formats
  console.log('Export Formats:', Object.values(ExportFormat));
};

// Example: Error handling with validation
export const demonstrateErrorHandling = () => {
  try {
    // This will fail validation
    validateRecordingMetadata({
      id: '', // Invalid: empty string
      timestamp: 'invalid-date', // Invalid: not a valid date
      duration: -5, // Invalid: negative number
      sampleRate: 0, // Invalid: must be positive
      channels: 0, // Invalid: must be positive
      bitDepth: 0, // Invalid: must be positive
      fileSize: -100, // Invalid: negative
      transcriptionStatus: 'unknown' // Invalid: not a valid enum value
    });
  } catch (error) {
    if (error instanceof ValidationError) {
      console.error(`Validation Error: ${error.message}`);
      if (error.field) {
        console.error(`Field: ${error.field}`);
      }
    }
  }
};