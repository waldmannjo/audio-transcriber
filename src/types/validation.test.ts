import { describe, it, expect } from 'vitest';
import {
  validateRecordingMetadata,
  validateTranscriptData,
  validateTranscriptionResult,
  validateTranscriptionSegment,
  validateRecordingEntry,
  validateRecordingState,
  validateTranscriptionLanguage,
  validateTranscriptionStatus,
  validateExportFormat,
  validateArray,
  ValidationError
} from './validation';
import {
  RecordingState,
  TranscriptionLanguage,
  TranscriptionStatus,
  ExportFormat
} from './interfaces';

describe('Data Model Validation', () => {
  describe('validateRecordingMetadata', () => {
    const validMetadata = {
      id: 'test-id-123',
      timestamp: '2024-01-15T14:30:25.000Z',
      duration: 120.5,
      sampleRate: 44100,
      channels: 2,
      bitDepth: 16,
      fileSize: 1024000,
      transcriptionStatus: TranscriptionStatus.PENDING,
      transcriptionLanguage: TranscriptionLanguage.ENGLISH,
      title: 'Test Recording',
      tags: ['meeting', 'important']
    };

    it('should validate correct RecordingMetadata', () => {
      expect(() => validateRecordingMetadata(validMetadata)).not.toThrow();
      const result = validateRecordingMetadata(validMetadata);
      expect(result).toEqual(validMetadata);
    });

    it('should throw error for non-object input', () => {
      expect(() => validateRecordingMetadata(null)).toThrow(ValidationError);
      expect(() => validateRecordingMetadata('string')).toThrow(ValidationError);
      expect(() => validateRecordingMetadata(123)).toThrow(ValidationError);
    });

    it('should throw error for missing required fields', () => {
      const { id, ...withoutId } = validMetadata;
      expect(() => validateRecordingMetadata(withoutId)).toThrow('id must be a non-empty string');

      const { timestamp, ...withoutTimestamp } = validMetadata;
      expect(() => validateRecordingMetadata(withoutTimestamp)).toThrow('timestamp must be a valid date string');

      const { duration, ...withoutDuration } = validMetadata;
      expect(() => validateRecordingMetadata(withoutDuration)).toThrow('duration must be a non-negative number');
    });

    it('should throw error for invalid field types', () => {
      expect(() => validateRecordingMetadata({ ...validMetadata, id: '' }))
        .toThrow('id must be a non-empty string');

      expect(() => validateRecordingMetadata({ ...validMetadata, duration: -1 }))
        .toThrow('duration must be a non-negative number');

      expect(() => validateRecordingMetadata({ ...validMetadata, sampleRate: 0 }))
        .toThrow('sampleRate must be a positive number');

      expect(() => validateRecordingMetadata({ ...validMetadata, transcriptionLanguage: 'invalid' }))
        .toThrow('transcriptionLanguage must be a valid TranscriptionLanguage');
    });

    it('should validate optional fields correctly', () => {
      const minimalMetadata = {
        id: 'test-id',
        timestamp: '2024-01-15T14:30:25.000Z',
        duration: 120,
        sampleRate: 44100,
        channels: 2,
        bitDepth: 16,
        fileSize: 1024,
        transcriptionStatus: TranscriptionStatus.PENDING
      };

      expect(() => validateRecordingMetadata(minimalMetadata)).not.toThrow();
    });
  });

  describe('validateTranscriptionSegment', () => {
    const validSegment = {
      start: 0.5,
      end: 5.2,
      text: 'Hello world',
      confidence: 0.95
    };

    it('should validate correct TranscriptionSegment', () => {
      expect(() => validateTranscriptionSegment(validSegment)).not.toThrow();
      const result = validateTranscriptionSegment(validSegment);
      expect(result).toEqual(validSegment);
    });

    it('should throw error for invalid time values', () => {
      expect(() => validateTranscriptionSegment({ ...validSegment, start: -1 }))
        .toThrow('start must be a non-negative number');

      expect(() => validateTranscriptionSegment({ ...validSegment, end: 0.3 }))
        .toThrow('end must be greater than start');
    });

    it('should throw error for invalid confidence values', () => {
      expect(() => validateTranscriptionSegment({ ...validSegment, confidence: -0.1 }))
        .toThrow('confidence must be a number between 0 and 1');

      expect(() => validateTranscriptionSegment({ ...validSegment, confidence: 1.1 }))
        .toThrow('confidence must be a number between 0 and 1');
    });

    it('should allow empty text', () => {
      expect(() => validateTranscriptionSegment({ ...validSegment, text: '' })).not.toThrow();
    });
  });

  describe('validateTranscriptionResult', () => {
    const validResult = {
      text: 'Complete transcription text',
      confidence: 0.92,
      language: 'en',
      segments: [
        { start: 0, end: 2.5, text: 'Hello', confidence: 0.95 },
        { start: 2.5, end: 5.0, text: 'world', confidence: 0.89 }
      ]
    };

    it('should validate correct TranscriptionResult', () => {
      expect(() => validateTranscriptionResult(validResult)).not.toThrow();
      const result = validateTranscriptionResult(validResult);
      expect(result).toEqual(validResult);
    });

    it('should validate segments array', () => {
      const invalidSegments = {
        ...validResult,
        segments: [{ start: 0, end: 2.5, text: 'Hello', confidence: 1.5 }]
      };

      expect(() => validateTranscriptionResult(invalidSegments))
        .toThrow('Invalid segment at index 0');
    });

    it('should require segments to be an array', () => {
      expect(() => validateTranscriptionResult({ ...validResult, segments: 'not-array' }))
        .toThrow('segments must be an array');
    });
  });

  describe('validateTranscriptData', () => {
    const validTranscriptData = {
      recordingId: 'recording-123',
      language: 'en',
      model: 'whisper-base',
      confidence: 0.88,
      processingTime: 45.2,
      fullText: 'This is the full transcript text',
      segments: [
        { start: 0, end: 2.5, text: 'This is', confidence: 0.95 },
        { start: 2.5, end: 5.0, text: 'the full', confidence: 0.89 }
      ],
      createdAt: '2024-01-15T14:30:25.000Z',
      editedAt: '2024-01-15T15:00:00.000Z'
    };

    it('should validate correct TranscriptData', () => {
      expect(() => validateTranscriptData(validTranscriptData)).not.toThrow();
      const result = validateTranscriptData(validTranscriptData);
      expect(result).toEqual(validTranscriptData);
    });

    it('should validate without optional editedAt', () => {
      const { editedAt, ...withoutEditedAt } = validTranscriptData;
      expect(() => validateTranscriptData(withoutEditedAt)).not.toThrow();
    });

    it('should throw error for invalid dates', () => {
      expect(() => validateTranscriptData({ ...validTranscriptData, createdAt: 'invalid-date' }))
        .toThrow('createdAt must be a valid date string');

      expect(() => validateTranscriptData({ ...validTranscriptData, editedAt: 'invalid-date' }))
        .toThrow('editedAt must be a valid date string');
    });
  });

  describe('validateRecordingEntry', () => {
    const validEntry = {
      id: 'entry-123',
      timestamp: new Date('2024-01-15T14:30:25.000Z'),
      duration: 120.5,
      audioFilePath: '/path/to/audio.wav',
      transcriptFilePath: '/path/to/transcript.json',
      language: TranscriptionLanguage.GERMAN,
      title: 'Meeting Recording'
    };

    it('should validate correct RecordingEntry', () => {
      expect(() => validateRecordingEntry(validEntry)).not.toThrow();
      const result = validateRecordingEntry(validEntry);
      expect(result).toEqual(validEntry);
    });

    it('should validate without optional fields', () => {
      const minimalEntry = {
        id: 'entry-123',
        timestamp: new Date('2024-01-15T14:30:25.000Z'),
        duration: 120.5,
        audioFilePath: '/path/to/audio.wav'
      };

      expect(() => validateRecordingEntry(minimalEntry)).not.toThrow();
    });

    it('should throw error for invalid timestamp', () => {
      expect(() => validateRecordingEntry({ ...validEntry, timestamp: 'invalid-date' }))
        .toThrow('timestamp must be a valid Date object');
    });
  });

  describe('Enum Validation Functions', () => {
    describe('validateRecordingState', () => {
      it('should validate correct RecordingState values', () => {
        expect(validateRecordingState(RecordingState.IDLE)).toBe(RecordingState.IDLE);
        expect(validateRecordingState(RecordingState.RECORDING)).toBe(RecordingState.RECORDING);
        expect(validateRecordingState(RecordingState.ERROR)).toBe(RecordingState.ERROR);
      });

      it('should throw error for invalid values', () => {
        expect(() => validateRecordingState('invalid')).toThrow('Invalid RecordingState value');
        expect(() => validateRecordingState(123)).toThrow('Invalid RecordingState value');
      });
    });

    describe('validateTranscriptionLanguage', () => {
      it('should validate correct TranscriptionLanguage values', () => {
        expect(validateTranscriptionLanguage(TranscriptionLanguage.ENGLISH)).toBe(TranscriptionLanguage.ENGLISH);
        expect(validateTranscriptionLanguage(TranscriptionLanguage.GERMAN)).toBe(TranscriptionLanguage.GERMAN);
      });

      it('should throw error for invalid values', () => {
        expect(() => validateTranscriptionLanguage('fr')).toThrow('Invalid TranscriptionLanguage value');
      });
    });

    describe('validateTranscriptionStatus', () => {
      it('should validate correct TranscriptionStatus values', () => {
        expect(validateTranscriptionStatus(TranscriptionStatus.PENDING)).toBe(TranscriptionStatus.PENDING);
        expect(validateTranscriptionStatus(TranscriptionStatus.COMPLETED)).toBe(TranscriptionStatus.COMPLETED);
      });

      it('should throw error for invalid values', () => {
        expect(() => validateTranscriptionStatus('unknown')).toThrow('Invalid TranscriptionStatus value');
      });
    });

    describe('validateExportFormat', () => {
      it('should validate correct ExportFormat values', () => {
        expect(validateExportFormat(ExportFormat.TXT)).toBe(ExportFormat.TXT);
        expect(validateExportFormat(ExportFormat.JSON)).toBe(ExportFormat.JSON);
      });

      it('should throw error for invalid values', () => {
        expect(() => validateExportFormat('pdf')).toThrow('Invalid ExportFormat value');
      });
    });
  });

  describe('validateArray', () => {
    const mockValidator = (item: any) => {
      if (typeof item !== 'string') {
        throw new ValidationError('Item must be a string');
      }
      return item;
    };

    it('should validate array of valid items', () => {
      const result = validateArray(['a', 'b', 'c'], mockValidator, 'testArray');
      expect(result).toEqual(['a', 'b', 'c']);
    });

    it('should throw error for non-array input', () => {
      expect(() => validateArray('not-array', mockValidator, 'testArray'))
        .toThrow('testArray must be an array');
    });

    it('should throw error for invalid items in array', () => {
      expect(() => validateArray(['a', 123, 'c'], mockValidator, 'testArray'))
        .toThrow('Invalid item at index 1 in testArray');
    });
  });

  describe('ValidationError', () => {
    it('should create ValidationError with message', () => {
      const error = new ValidationError('Test error');
      expect(error.message).toBe('Test error');
      expect(error.name).toBe('ValidationError');
      expect(error.field).toBeUndefined();
    });

    it('should create ValidationError with field', () => {
      const error = new ValidationError('Test error', 'testField');
      expect(error.message).toBe('Test error');
      expect(error.field).toBe('testField');
    });
  });
});