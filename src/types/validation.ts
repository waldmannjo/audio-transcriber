// Data validation functions for all models

import { 
  RecordingMetadata, 
  TranscriptData, 
  TranscriptionResult, 
  TranscriptionSegment,
  RecordingEntry,
  TranscriptionLanguage,
  TranscriptionStatus,
  RecordingState,
  ExportFormat
} from './interfaces';

// Validation error class
export class ValidationError extends Error {
  constructor(message: string, public field?: string) {
    super(message);
    this.name = 'ValidationError';
  }
}

// Helper functions
const isValidString = (value: any, minLength = 1): boolean => {
  return typeof value === 'string' && value.length >= minLength;
};

const isValidNumber = (value: any, min = 0): boolean => {
  return typeof value === 'number' && !isNaN(value) && value >= min;
};

const isValidDate = (value: any): boolean => {
  if (typeof value === 'string') {
    const date = new Date(value);
    return !isNaN(date.getTime());
  }
  return value instanceof Date && !isNaN(value.getTime());
};

const isValidEnum = <T>(value: any, enumObject: Record<string, T>): boolean => {
  return Object.values(enumObject).includes(value);
};

// RecordingMetadata validation
export const validateRecordingMetadata = (data: any): RecordingMetadata => {
  if (!data || typeof data !== 'object') {
    throw new ValidationError('RecordingMetadata must be an object');
  }

  if (!isValidString(data.id)) {
    throw new ValidationError('id must be a non-empty string', 'id');
  }

  if (!isValidDate(data.timestamp)) {
    throw new ValidationError('timestamp must be a valid date string', 'timestamp');
  }

  if (!isValidNumber(data.duration)) {
    throw new ValidationError('duration must be a non-negative number', 'duration');
  }

  if (!isValidNumber(data.sampleRate, 1)) {
    throw new ValidationError('sampleRate must be a positive number', 'sampleRate');
  }

  if (!isValidNumber(data.channels, 1)) {
    throw new ValidationError('channels must be a positive number', 'channels');
  }

  if (!isValidNumber(data.bitDepth, 1)) {
    throw new ValidationError('bitDepth must be a positive number', 'bitDepth');
  }

  if (!isValidNumber(data.fileSize)) {
    throw new ValidationError('fileSize must be a non-negative number', 'fileSize');
  }

  if (data.transcriptionLanguage !== undefined && 
      !isValidEnum(data.transcriptionLanguage, TranscriptionLanguage)) {
    throw new ValidationError('transcriptionLanguage must be a valid TranscriptionLanguage', 'transcriptionLanguage');
  }

  if (!isValidEnum(data.transcriptionStatus, TranscriptionStatus)) {
    throw new ValidationError('transcriptionStatus must be a valid TranscriptionStatus', 'transcriptionStatus');
  }

  if (data.title !== undefined && !isValidString(data.title, 0)) {
    throw new ValidationError('title must be a string', 'title');
  }

  if (data.tags !== undefined) {
    if (!Array.isArray(data.tags) || !data.tags.every((tag: any) => isValidString(tag))) {
      throw new ValidationError('tags must be an array of strings', 'tags');
    }
  }

  return data as RecordingMetadata;
};

// TranscriptionSegment validation
export const validateTranscriptionSegment = (data: any): TranscriptionSegment => {
  if (!data || typeof data !== 'object') {
    throw new ValidationError('TranscriptionSegment must be an object');
  }

  if (!isValidNumber(data.start)) {
    throw new ValidationError('start must be a non-negative number', 'start');
  }

  if (!isValidNumber(data.end)) {
    throw new ValidationError('end must be a non-negative number', 'end');
  }

  if (data.end <= data.start) {
    throw new ValidationError('end must be greater than start', 'end');
  }

  if (!isValidString(data.text, 0)) {
    throw new ValidationError('text must be a string', 'text');
  }

  if (!isValidNumber(data.confidence) || data.confidence < 0 || data.confidence > 1) {
    throw new ValidationError('confidence must be a number between 0 and 1', 'confidence');
  }

  return data as TranscriptionSegment;
};

// TranscriptionResult validation
export const validateTranscriptionResult = (data: any): TranscriptionResult => {
  if (!data || typeof data !== 'object') {
    throw new ValidationError('TranscriptionResult must be an object');
  }

  if (!isValidString(data.text, 0)) {
    throw new ValidationError('text must be a string', 'text');
  }

  if (!isValidNumber(data.confidence) || data.confidence < 0 || data.confidence > 1) {
    throw new ValidationError('confidence must be a number between 0 and 1', 'confidence');
  }

  if (!isValidString(data.language)) {
    throw new ValidationError('language must be a non-empty string', 'language');
  }

  if (!Array.isArray(data.segments)) {
    throw new ValidationError('segments must be an array', 'segments');
  }

  // Validate each segment
  data.segments.forEach((segment: any, index: number) => {
    try {
      validateTranscriptionSegment(segment);
    } catch (error) {
      throw new ValidationError(`Invalid segment at index ${index}: ${error.message}`, `segments[${index}]`);
    }
  });

  return data as TranscriptionResult;
};

// TranscriptData validation
export const validateTranscriptData = (data: any): TranscriptData => {
  if (!data || typeof data !== 'object') {
    throw new ValidationError('TranscriptData must be an object');
  }

  if (!isValidString(data.recordingId)) {
    throw new ValidationError('recordingId must be a non-empty string', 'recordingId');
  }

  if (!isValidString(data.language)) {
    throw new ValidationError('language must be a non-empty string', 'language');
  }

  if (!isValidString(data.model)) {
    throw new ValidationError('model must be a non-empty string', 'model');
  }

  if (!isValidNumber(data.confidence) || data.confidence < 0 || data.confidence > 1) {
    throw new ValidationError('confidence must be a number between 0 and 1', 'confidence');
  }

  if (!isValidNumber(data.processingTime)) {
    throw new ValidationError('processingTime must be a non-negative number', 'processingTime');
  }

  if (!isValidString(data.fullText, 0)) {
    throw new ValidationError('fullText must be a string', 'fullText');
  }

  if (!Array.isArray(data.segments)) {
    throw new ValidationError('segments must be an array', 'segments');
  }

  // Validate each segment
  data.segments.forEach((segment: any, index: number) => {
    try {
      validateTranscriptionSegment(segment);
    } catch (error) {
      throw new ValidationError(`Invalid segment at index ${index}: ${error.message}`, `segments[${index}]`);
    }
  });

  if (!isValidDate(data.createdAt)) {
    throw new ValidationError('createdAt must be a valid date string', 'createdAt');
  }

  if (data.editedAt !== undefined && !isValidDate(data.editedAt)) {
    throw new ValidationError('editedAt must be a valid date string', 'editedAt');
  }

  return data as TranscriptData;
};

// RecordingEntry validation
export const validateRecordingEntry = (data: any): RecordingEntry => {
  if (!data || typeof data !== 'object') {
    throw new ValidationError('RecordingEntry must be an object');
  }

  if (!isValidString(data.id)) {
    throw new ValidationError('id must be a non-empty string', 'id');
  }

  if (!isValidDate(data.timestamp)) {
    throw new ValidationError('timestamp must be a valid Date object', 'timestamp');
  }

  if (!isValidNumber(data.duration)) {
    throw new ValidationError('duration must be a non-negative number', 'duration');
  }

  if (!isValidString(data.audioFilePath)) {
    throw new ValidationError('audioFilePath must be a non-empty string', 'audioFilePath');
  }

  if (data.transcriptFilePath !== undefined && !isValidString(data.transcriptFilePath)) {
    throw new ValidationError('transcriptFilePath must be a string', 'transcriptFilePath');
  }

  if (data.language !== undefined && !isValidEnum(data.language, TranscriptionLanguage)) {
    throw new ValidationError('language must be a valid TranscriptionLanguage', 'language');
  }

  if (data.title !== undefined && !isValidString(data.title, 0)) {
    throw new ValidationError('title must be a string', 'title');
  }

  return data as RecordingEntry;
};

// Enum validation functions
export const validateRecordingState = (value: any): RecordingState => {
  if (!isValidEnum(value, RecordingState)) {
    throw new ValidationError('Invalid RecordingState value');
  }
  return value as RecordingState;
};

export const validateTranscriptionLanguage = (value: any): TranscriptionLanguage => {
  if (!isValidEnum(value, TranscriptionLanguage)) {
    throw new ValidationError('Invalid TranscriptionLanguage value');
  }
  return value as TranscriptionLanguage;
};

export const validateTranscriptionStatus = (value: any): TranscriptionStatus => {
  if (!isValidEnum(value, TranscriptionStatus)) {
    throw new ValidationError('Invalid TranscriptionStatus value');
  }
  return value as TranscriptionStatus;
};

export const validateExportFormat = (value: any): ExportFormat => {
  if (!isValidEnum(value, ExportFormat)) {
    throw new ValidationError('Invalid ExportFormat value');
  }
  return value as ExportFormat;
};

// Utility function to validate arrays of objects
export const validateArray = <T>(
  data: any, 
  validator: (item: any) => T, 
  fieldName: string
): T[] => {
  if (!Array.isArray(data)) {
    throw new ValidationError(`${fieldName} must be an array`);
  }

  return data.map((item, index) => {
    try {
      return validator(item);
    } catch (error) {
      throw new ValidationError(`Invalid item at index ${index} in ${fieldName}: ${error.message}`);
    }
  });
};