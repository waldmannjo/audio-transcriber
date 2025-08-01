import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import * as fs from 'fs/promises';
import * as path from 'path';
import { FileManager, RecordingFilter } from './FileManager';
import { 
  TranscriptionResult, 
  TranscriptionStatus, 
  TranscriptionLanguage, 
  ExportFormat 
} from '../types';

// Mock fs module
vi.mock('fs/promises');

describe('FileManager', () => {
  let fileManager: FileManager;
  let mockRecordingsDir: string;
  const mockedFs = vi.mocked(fs);

  beforeEach(() => {
    vi.clearAllMocks();
    mockRecordingsDir = '/test/recordings';
    fileManager = new FileManager(mockRecordingsDir);
  });

  afterEach(() => {
    vi.resetAllMocks();
  });

  describe('constructor and utility methods', () => {
    it('should create FileManager instance', () => {
      expect(fileManager).toBeInstanceOf(FileManager);
    });

    it('should get recordings directory', () => {
      expect(fileManager.getRecordingsDirectory()).toBe(mockRecordingsDir);
    });

    it('should set recordings directory', () => {
      const newDir = '/new/recordings';
      fileManager.setRecordingsDirectory(newDir);
      expect(fileManager.getRecordingsDirectory()).toBe(newDir);
    });

    it('should use default directory when none provided', () => {
      const defaultFileManager = new FileManager();
      expect(defaultFileManager.getRecordingsDirectory()).toBe(path.join(process.cwd(), 'recordings'));
    });
  });

  describe('initialize', () => {
    it('should create recordings directory and index file', async () => {
      mockedFs.mkdir.mockResolvedValue(undefined);
      mockedFs.access.mockRejectedValue(new Error('File not found'));
      mockedFs.writeFile.mockResolvedValue(undefined);

      await fileManager.initialize();

      expect(mockedFs.mkdir).toHaveBeenCalledWith(mockRecordingsDir, { recursive: true });
      expect(mockedFs.access).toHaveBeenCalledWith(path.join(mockRecordingsDir, 'index.json'));
      expect(mockedFs.writeFile).toHaveBeenCalledWith(
        path.join(mockRecordingsDir, 'index.json'),
        JSON.stringify([], null, 2)
      );
    });

    it('should not create index file if it already exists', async () => {
      mockedFs.mkdir.mockResolvedValue(undefined);
      mockedFs.access.mockResolvedValue(undefined);

      await fileManager.initialize();

      expect(mockedFs.mkdir).toHaveBeenCalledWith(mockRecordingsDir, { recursive: true });
      expect(mockedFs.access).toHaveBeenCalledWith(path.join(mockRecordingsDir, 'index.json'));
      expect(mockedFs.writeFile).not.toHaveBeenCalled();
    });

    it('should throw error if initialization fails', async () => {
      mockedFs.mkdir.mockRejectedValue(new Error('Permission denied'));

      await expect(fileManager.initialize()).rejects.toThrow('Failed to initialize FileManager: Permission denied');
    });
  });

  describe('saveRecording', () => {
    it('should save audio data and create metadata', async () => {
      const audioData = Buffer.from('fake audio data');
      const mockDate = new Date('2024-01-15T14:30:25.000Z');
      vi.setSystemTime(mockDate);

      mockedFs.mkdir.mockResolvedValue(undefined);
      mockedFs.writeFile.mockResolvedValue(undefined);
      mockedFs.readFile.mockResolvedValue('[]');

      const result = await fileManager.saveRecording(audioData);

      const expectedId = '2024-01-15_14-30-25-000';
      const expectedDir = path.join(mockRecordingsDir, expectedId);
      const expectedAudioPath = path.join(expectedDir, 'audio.wav');

      expect(mockedFs.mkdir).toHaveBeenCalledWith(expectedDir, { recursive: true });
      expect(mockedFs.writeFile).toHaveBeenCalledWith(expectedAudioPath, audioData);
      expect(result).toBe(expectedAudioPath);

      // Check metadata was saved
      const metadataCall = mockedFs.writeFile.mock.calls.find(call => 
        call[0].toString().endsWith('metadata.json')
      );
      expect(metadataCall).toBeDefined();
      
      const metadata = JSON.parse(metadataCall![1] as string);
      expect(metadata).toMatchObject({
        id: expectedId,
        timestamp: mockDate.toISOString(),
        duration: 0,
        sampleRate: 44100,
        channels: 2,
        bitDepth: 16,
        fileSize: audioData.length,
        transcriptionStatus: TranscriptionStatus.PENDING
      });

      vi.useRealTimers();
    });

    it('should throw error if saving fails', async () => {
      const audioData = Buffer.from('fake audio data');
      mockedFs.mkdir.mockRejectedValue(new Error('Disk full'));

      await expect(fileManager.saveRecording(audioData)).rejects.toThrow('Failed to save recording: Disk full');
    });
  });

  describe('saveTranscript', () => {
    it('should save transcript data and update metadata', async () => {
      const transcriptData: TranscriptionResult = {
        text: 'Hello world',
        confidence: 0.95,
        language: 'en',
        segments: [
          { start: 0, end: 2, text: 'Hello world', confidence: 0.95 }
        ]
      };
      const audioFilePath = '/test/recordings/2024-01-15_14-30-25-000/audio.wav';

      mockedFs.writeFile.mockResolvedValue(undefined);
      
      // Mock loadIndex() call
      mockedFs.readFile.mockResolvedValueOnce(JSON.stringify([
        { id: '2024-01-15_14-30-25-000', audioFilePath: audioFilePath }
      ]));
      
      // Mock metadata file read
      mockedFs.readFile.mockResolvedValueOnce(JSON.stringify({
        id: '2024-01-15_14-30-25-000',
        timestamp: '2024-01-15T14:30:25.000Z',
        duration: 0,
        sampleRate: 44100,
        channels: 2,
        bitDepth: 16,
        fileSize: 1000,
        transcriptionStatus: TranscriptionStatus.PENDING
      }));

      const result = await fileManager.saveTranscript(transcriptData, audioFilePath);

      const expectedTranscriptPath = path.join('/test/recordings/2024-01-15_14-30-25-000', 'transcript.json');
      expect(result).toBe(expectedTranscriptPath);

      // Check transcript was saved
      const transcriptCall = mockedFs.writeFile.mock.calls.find(call => 
        call[0].toString().endsWith('transcript.json')
      );
      expect(transcriptCall).toBeDefined();
      
      const savedTranscript = JSON.parse(transcriptCall![1] as string);
      expect(savedTranscript).toMatchObject({
        recordingId: '2024-01-15_14-30-25-000',
        language: 'en',
        model: 'whisper.cpp',
        confidence: 0.95,
        fullText: 'Hello world',
        segments: transcriptData.segments
      });
    });

    it('should throw error if saving transcript fails', async () => {
      const transcriptData: TranscriptionResult = {
        text: 'Hello world',
        confidence: 0.95,
        language: 'en',
        segments: []
      };
      const audioFilePath = '/test/recordings/test/audio.wav';

      mockedFs.writeFile.mockRejectedValue(new Error('Write failed'));

      await expect(fileManager.saveTranscript(transcriptData, audioFilePath)).rejects.toThrow('Failed to save transcript: Write failed');
    });
  });

  describe('getRecordings', () => {
    it('should return list of recordings with metadata', async () => {
      const mockIndex = [
        { id: 'recording1', audioFilePath: '/test/recordings/recording1/audio.wav' },
        { id: 'recording2', audioFilePath: '/test/recordings/recording2/audio.wav' }
      ];

      const mockMetadata1 = {
        id: 'recording1',
        timestamp: '2024-01-15T14:30:25.000Z',
        duration: 120,
        sampleRate: 44100,
        channels: 2,
        bitDepth: 16,
        fileSize: 1000,
        transcriptionStatus: TranscriptionStatus.COMPLETED,
        transcriptionLanguage: TranscriptionLanguage.ENGLISH,
        title: 'Test Recording 1'
      };

      const mockMetadata2 = {
        id: 'recording2',
        timestamp: '2024-01-15T15:30:25.000Z',
        duration: 60,
        sampleRate: 44100,
        channels: 2,
        bitDepth: 16,
        fileSize: 500,
        transcriptionStatus: TranscriptionStatus.PENDING
      };

      mockedFs.readFile
        .mockResolvedValueOnce(JSON.stringify(mockIndex))
        .mockResolvedValueOnce(JSON.stringify(mockMetadata1))
        .mockResolvedValueOnce(JSON.stringify(mockMetadata2));

      mockedFs.access
        .mockResolvedValueOnce(undefined) // transcript exists for recording1
        .mockRejectedValueOnce(new Error('Not found')); // transcript doesn't exist for recording2

      const recordings = await fileManager.getRecordings();

      expect(recordings).toHaveLength(2);
      // Should be sorted by timestamp (newest first)
      expect(recordings[0]).toMatchObject({
        id: 'recording2',
        timestamp: new Date('2024-01-15T15:30:25.000Z'),
        duration: 60,
        audioFilePath: '/test/recordings/recording2/audio.wav',
        transcriptFilePath: undefined
      });
      expect(recordings[1]).toMatchObject({
        id: 'recording1',
        timestamp: new Date('2024-01-15T14:30:25.000Z'),
        duration: 120,
        audioFilePath: '/test/recordings/recording1/audio.wav',
        transcriptFilePath: path.join('/test/recordings/recording1', 'transcript.json'),
        language: TranscriptionLanguage.ENGLISH,
        title: 'Test Recording 1'
      });
    });

    it('should return empty array if no recordings exist', async () => {
      mockedFs.readFile.mockResolvedValue('[]');

      const recordings = await fileManager.getRecordings();

      expect(recordings).toEqual([]);
    });

    it('should handle corrupted index file', async () => {
      mockedFs.readFile.mockRejectedValue(new Error('File not found'));

      const recordings = await fileManager.getRecordings();

      expect(recordings).toEqual([]);
    });

    it('should skip corrupted recording entries', async () => {
      const mockIndex = [
        { id: 'recording1', audioFilePath: '/test/recordings/recording1/audio.wav' },
        { id: 'recording2', audioFilePath: '/test/recordings/recording2/audio.wav' }
      ];

      const mockMetadata1 = {
        id: 'recording1',
        timestamp: '2024-01-15T14:30:25.000Z',
        duration: 120,
        sampleRate: 44100,
        channels: 2,
        bitDepth: 16,
        fileSize: 1000,
        transcriptionStatus: TranscriptionStatus.COMPLETED
      };

      mockedFs.readFile
        .mockResolvedValueOnce(JSON.stringify(mockIndex))
        .mockResolvedValueOnce(JSON.stringify(mockMetadata1))
        .mockRejectedValueOnce(new Error('Corrupted metadata')); // recording2 metadata fails

      mockedFs.access.mockResolvedValueOnce(undefined);

      const recordings = await fileManager.getRecordings();

      expect(recordings).toHaveLength(1);
      expect(recordings[0].id).toBe('recording1');
    });
  });

  describe('deleteRecording', () => {
    it('should delete recording directory and update index', async () => {
      const mockIndex = [
        { id: 'recording1', audioFilePath: '/test/recordings/recording1/audio.wav' },
        { id: 'recording2', audioFilePath: '/test/recordings/recording2/audio.wav' }
      ];

      mockedFs.readFile.mockResolvedValue(JSON.stringify(mockIndex));
      mockedFs.rm.mockResolvedValue(undefined);
      mockedFs.writeFile.mockResolvedValue(undefined);

      await fileManager.deleteRecording('recording1');

      expect(mockedFs.rm).toHaveBeenCalledWith('/test/recordings/recording1', { recursive: true, force: true });
      
      // Check index was updated
      const writeCall = mockedFs.writeFile.mock.calls.find(call => 
        call[0].toString().endsWith('index.json')
      );
      expect(writeCall).toBeDefined();
      
      const updatedIndex = JSON.parse(writeCall![1] as string);
      expect(updatedIndex).toEqual([
        { id: 'recording2', audioFilePath: '/test/recordings/recording2/audio.wav' }
      ]);
    });

    it('should throw error if recording not found', async () => {
      mockedFs.readFile.mockResolvedValue('[]');

      await expect(fileManager.deleteRecording('nonexistent')).rejects.toThrow('Recording with id nonexistent not found');
    });

    it('should throw error if deletion fails', async () => {
      const mockIndex = [
        { id: 'recording1', audioFilePath: '/test/recordings/recording1/audio.wav' }
      ];

      mockedFs.readFile.mockResolvedValue(JSON.stringify(mockIndex));
      mockedFs.rm.mockRejectedValue(new Error('Permission denied'));

      await expect(fileManager.deleteRecording('recording1')).rejects.toThrow('Failed to delete recording: Permission denied');
    });
  });

  describe('exportTranscript', () => {
    it('should export transcript as TXT format', async () => {
      const mockIndex = [
        { id: 'recording1', audioFilePath: '/test/recordings/recording1/audio.wav' }
      ];

      const mockTranscript = {
        recordingId: 'recording1',
        language: 'en',
        model: 'whisper.cpp',
        confidence: 0.95,
        processingTime: 30,
        fullText: 'Hello world, this is a test transcript.',
        segments: [],
        createdAt: '2024-01-15T14:30:25.000Z'
      };

      mockedFs.readFile
        .mockResolvedValueOnce(JSON.stringify(mockIndex))
        .mockResolvedValueOnce(JSON.stringify(mockTranscript));
      mockedFs.access.mockResolvedValue(undefined);
      mockedFs.writeFile.mockResolvedValue(undefined);

      const result = await fileManager.exportTranscript('recording1', ExportFormat.TXT);

      expect(result).toMatch(/transcript_recording1_.*\.txt$/);
      
      const writeCall = mockedFs.writeFile.mock.calls.find(call => 
        call[0].toString().endsWith('.txt')
      );
      expect(writeCall).toBeDefined();
      const content = writeCall![1] as string;
      expect(content).toContain('Transcript for Recording: recording1');
      expect(content).toContain('Language: en');
      expect(content).toContain('Confidence: 95.0%');
      expect(content).toContain('--- TRANSCRIPT ---');
      expect(content).toContain('Hello world, this is a test transcript.');
    });

    it('should export transcript as JSON format', async () => {
      const mockIndex = [
        { id: 'recording1', audioFilePath: '/test/recordings/recording1/audio.wav' }
      ];

      const mockTranscript = {
        recordingId: 'recording1',
        language: 'en',
        model: 'whisper.cpp',
        confidence: 0.95,
        processingTime: 30,
        fullText: 'Hello world',
        segments: [],
        createdAt: '2024-01-15T14:30:25.000Z'
      };

      mockedFs.readFile
        .mockResolvedValueOnce(JSON.stringify(mockIndex))
        .mockResolvedValueOnce(JSON.stringify(mockTranscript));
      mockedFs.access.mockResolvedValue(undefined);
      mockedFs.writeFile.mockResolvedValue(undefined);

      const result = await fileManager.exportTranscript('recording1', ExportFormat.JSON);

      expect(result).toMatch(/transcript_recording1_.*\.json$/);
      
      const writeCall = mockedFs.writeFile.mock.calls.find(call => 
        call[0].toString().endsWith('.json')
      );
      expect(writeCall).toBeDefined();
      const content = writeCall![1] as string;
      const exportedData = JSON.parse(content);
      expect(exportedData).toMatchObject(mockTranscript);
      expect(exportedData.exportedAt).toBeDefined();
      expect(exportedData.exportFormat).toBe('json');
    });

    it('should throw error if recording not found', async () => {
      mockedFs.readFile.mockResolvedValue('[]');

      await expect(fileManager.exportTranscript('nonexistent', ExportFormat.TXT)).rejects.toThrow('Recording with id nonexistent not found');
    });

    it('should throw error if transcript not found', async () => {
      const mockIndex = [
        { id: 'recording1', audioFilePath: '/test/recordings/recording1/audio.wav' }
      ];

      mockedFs.readFile.mockResolvedValue(JSON.stringify(mockIndex));
      mockedFs.access.mockRejectedValue(new Error('File not found'));

      await expect(fileManager.exportTranscript('recording1', ExportFormat.TXT)).rejects.toThrow('Transcript not found for recording recording1');
    });

    it('should throw error for unsupported export format', async () => {
      const mockIndex = [
        { id: 'recording1', audioFilePath: '/test/recordings/recording1/audio.wav' }
      ];

      const mockTranscript = {
        recordingId: 'recording1',
        language: 'en',
        model: 'whisper.cpp',
        confidence: 0.95,
        processingTime: 30,
        fullText: 'Hello world',
        segments: [],
        createdAt: '2024-01-15T14:30:25.000Z'
      };

      mockedFs.readFile
        .mockResolvedValueOnce(JSON.stringify(mockIndex))
        .mockResolvedValueOnce(JSON.stringify(mockTranscript));
      mockedFs.access.mockResolvedValue(undefined);

      await expect(fileManager.exportTranscript('recording1', 'pdf' as ExportFormat)).rejects.toThrow('Unsupported export format: pdf');
    });
  });

  describe('getRecordings with filters', () => {
    const mockRecordings = [
      {
        index: { id: 'recording1', audioFilePath: '/test/recordings/recording1/audio.wav' },
        metadata: {
          id: 'recording1',
          timestamp: '2024-01-15T14:30:25.000Z',
          duration: 120,
          sampleRate: 44100,
          channels: 2,
          bitDepth: 16,
          fileSize: 1000,
          transcriptionStatus: TranscriptionStatus.COMPLETED,
          transcriptionLanguage: TranscriptionLanguage.ENGLISH,
          title: 'Team Meeting'
        }
      },
      {
        index: { id: 'recording2', audioFilePath: '/test/recordings/recording2/audio.wav' },
        metadata: {
          id: 'recording2',
          timestamp: '2024-01-16T10:15:30.000Z',
          duration: 60,
          sampleRate: 44100,
          channels: 2,
          bitDepth: 16,
          fileSize: 500,
          transcriptionStatus: TranscriptionStatus.PENDING,
          transcriptionLanguage: TranscriptionLanguage.GERMAN,
          title: 'German Presentation'
        }
      }
    ];

    beforeEach(() => {
      const mockIndex = mockRecordings.map(r => r.index);
      mockedFs.readFile.mockResolvedValueOnce(JSON.stringify(mockIndex));
      
      // Mock metadata reads
      mockRecordings.forEach(recording => {
        mockedFs.readFile.mockResolvedValueOnce(JSON.stringify(recording.metadata));
      });

      // Mock transcript access checks
      mockedFs.access
        .mockResolvedValueOnce(undefined) // recording1 has transcript
        .mockRejectedValueOnce(new Error('Not found')); // recording2 doesn't have transcript
    });

    it('should filter recordings by language', async () => {
      const recordings = await fileManager.getRecordings({ language: TranscriptionLanguage.ENGLISH });

      expect(recordings).toHaveLength(1);
      expect(recordings[0].id).toBe('recording1');
      expect(recordings[0].language).toBe(TranscriptionLanguage.ENGLISH);
    });

    it('should filter recordings by date range', async () => {
      const dateFrom = new Date('2024-01-16T00:00:00.000Z');
      const recordings = await fileManager.getRecordings({ dateFrom });

      expect(recordings).toHaveLength(1);
      expect(recordings[0].id).toBe('recording2');
    });

    it('should filter recordings by transcript existence', async () => {
      const recordings = await fileManager.getRecordings({ hasTranscript: true });

      expect(recordings).toHaveLength(1);
      expect(recordings[0].id).toBe('recording1');
      expect(recordings[0].transcriptFilePath).toBeDefined();
    });

    it('should filter recordings by search text in title', async () => {
      const recordings = await fileManager.getRecordings({ searchText: 'german' });

      expect(recordings).toHaveLength(1);
      expect(recordings[0].id).toBe('recording2');
      expect(recordings[0].title).toBe('German Presentation');
    });

    it('should apply multiple filters', async () => {
      const recordings = await fileManager.getRecordings({ 
        hasTranscript: false,
        language: TranscriptionLanguage.GERMAN
      });

      expect(recordings).toHaveLength(1);
      expect(recordings[0].id).toBe('recording2');
    });

    it('should return empty array when no recordings match filters', async () => {
      const recordings = await fileManager.getRecordings({ 
        language: TranscriptionLanguage.ENGLISH,
        hasTranscript: false
      });

      expect(recordings).toHaveLength(0);
    });
  });

  describe('getRecordingById', () => {
    it('should return recording by ID', async () => {
      const mockIndex = [
        { id: 'recording1', audioFilePath: '/test/recordings/recording1/audio.wav' }
      ];

      const mockMetadata = {
        id: 'recording1',
        timestamp: '2024-01-15T14:30:25.000Z',
        duration: 120,
        sampleRate: 44100,
        channels: 2,
        bitDepth: 16,
        fileSize: 1000,
        transcriptionStatus: TranscriptionStatus.COMPLETED,
        title: 'Test Recording'
      };

      mockedFs.readFile
        .mockResolvedValueOnce(JSON.stringify(mockIndex))
        .mockResolvedValueOnce(JSON.stringify(mockMetadata));
      mockedFs.access.mockResolvedValue(undefined);

      const recording = await fileManager.getRecordingById('recording1');

      expect(recording).toBeDefined();
      expect(recording!.id).toBe('recording1');
      expect(recording!.title).toBe('Test Recording');
    });

    it('should return null if recording not found', async () => {
      mockedFs.readFile.mockResolvedValue('[]');

      const recording = await fileManager.getRecordingById('nonexistent');

      expect(recording).toBeNull();
    });
  });

  describe('getStorageStats', () => {
    it('should return storage statistics', async () => {
      const mockIndex = [
        { id: 'recording1', audioFilePath: '/test/recordings/recording1/audio.wav' },
        { id: 'recording2', audioFilePath: '/test/recordings/recording2/audio.wav' }
      ];

      const mockMetadata1 = {
        id: 'recording1',
        timestamp: '2024-01-15T14:30:25.000Z',
        duration: 120,
        sampleRate: 44100,
        channels: 2,
        bitDepth: 16,
        fileSize: 1000,
        transcriptionStatus: TranscriptionStatus.COMPLETED
      };

      const mockMetadata2 = {
        id: 'recording2',
        timestamp: '2024-01-16T10:15:30.000Z',
        duration: 60,
        sampleRate: 44100,
        channels: 2,
        bitDepth: 16,
        fileSize: 500,
        transcriptionStatus: TranscriptionStatus.PENDING
      };

      mockedFs.readFile
        .mockResolvedValueOnce(JSON.stringify(mockIndex))
        .mockResolvedValueOnce(JSON.stringify(mockMetadata1))
        .mockResolvedValueOnce(JSON.stringify(mockMetadata2));

      mockedFs.access
        .mockResolvedValueOnce(undefined)
        .mockResolvedValueOnce(undefined);

      mockedFs.stat
        .mockResolvedValueOnce({ size: 2048000 } as any)
        .mockResolvedValueOnce({ size: 1024000 } as any);

      const stats = await fileManager.getStorageStats();

      expect(stats).toEqual({
        totalRecordings: 2,
        totalSize: 3072000,
        totalDuration: 180
      });
    });
  });

  describe('updateRecordingTitle', () => {
    it('should update recording title', async () => {
      const mockIndex = [
        { id: 'recording1', audioFilePath: '/test/recordings/recording1/audio.wav' }
      ];

      const mockMetadata = {
        id: 'recording1',
        timestamp: '2024-01-15T14:30:25.000Z',
        duration: 120,
        sampleRate: 44100,
        channels: 2,
        bitDepth: 16,
        fileSize: 1000,
        transcriptionStatus: TranscriptionStatus.COMPLETED,
        title: 'Old Title'
      };

      mockedFs.readFile
        .mockResolvedValueOnce(JSON.stringify(mockIndex))
        .mockResolvedValueOnce(JSON.stringify(mockMetadata));
      mockedFs.writeFile.mockResolvedValue(undefined);

      await fileManager.updateRecordingTitle('recording1', 'New Title');

      const writeCall = mockedFs.writeFile.mock.calls.find(call => 
        call[0].toString().endsWith('metadata.json')
      );
      expect(writeCall).toBeDefined();
      
      const updatedMetadata = JSON.parse(writeCall![1] as string);
      expect(updatedMetadata.title).toBe('New Title');
    });
  });

  describe('updateRecordingDuration', () => {
    it('should update recording duration', async () => {
      const mockIndex = [
        { id: 'recording1', audioFilePath: '/test/recordings/recording1/audio.wav' }
      ];

      const mockMetadata = {
        id: 'recording1',
        timestamp: '2024-01-15T14:30:25.000Z',
        duration: 0,
        sampleRate: 44100,
        channels: 2,
        bitDepth: 16,
        fileSize: 1000,
        transcriptionStatus: TranscriptionStatus.PENDING
      };

      mockedFs.readFile
        .mockResolvedValueOnce(JSON.stringify(mockIndex))
        .mockResolvedValueOnce(JSON.stringify(mockMetadata));
      mockedFs.writeFile.mockResolvedValue(undefined);

      await fileManager.updateRecordingDuration('recording1', 125.5);

      const writeCall = mockedFs.writeFile.mock.calls.find(call => 
        call[0].toString().endsWith('metadata.json')
      );
      expect(writeCall).toBeDefined();
      
      const updatedMetadata = JSON.parse(writeCall![1] as string);
      expect(updatedMetadata.duration).toBe(125.5);
    });
  });

  describe('getRecordingsByStatus', () => {
    it('should return recordings filtered by transcription status', async () => {
      const mockIndex = [
        { id: 'recording1', audioFilePath: '/test/recordings/recording1/audio.wav' },
        { id: 'recording2', audioFilePath: '/test/recordings/recording2/audio.wav' }
      ];

      const mockMetadata1 = {
        id: 'recording1',
        timestamp: '2024-01-15T14:30:25.000Z',
        duration: 120,
        sampleRate: 44100,
        channels: 2,
        bitDepth: 16,
        fileSize: 1000,
        transcriptionStatus: TranscriptionStatus.COMPLETED
      };

      const mockMetadata2 = {
        id: 'recording2',
        timestamp: '2024-01-16T10:15:30.000Z',
        duration: 60,
        sampleRate: 44100,
        channels: 2,
        bitDepth: 16,
        fileSize: 500,
        transcriptionStatus: TranscriptionStatus.PENDING
      };

      mockedFs.readFile
        .mockResolvedValueOnce(JSON.stringify(mockIndex))
        .mockResolvedValueOnce(JSON.stringify(mockMetadata1))
        .mockResolvedValueOnce(JSON.stringify(mockMetadata2));

      mockedFs.access
        .mockResolvedValueOnce(undefined)
        .mockRejectedValueOnce(new Error('Not found'));

      const recordings = await fileManager.getRecordingsByStatus(TranscriptionStatus.COMPLETED);

      expect(recordings).toHaveLength(1);
      expect(recordings[0].id).toBe('recording1');
    });

    it('should return empty array if no recordings match status', async () => {
      const mockIndex = [
        { id: 'recording1', audioFilePath: '/test/recordings/recording1/audio.wav' }
      ];

      const mockMetadata = {
        id: 'recording1',
        timestamp: '2024-01-15T14:30:25.000Z',
        duration: 120,
        sampleRate: 44100,
        channels: 2,
        bitDepth: 16,
        fileSize: 1000,
        transcriptionStatus: TranscriptionStatus.COMPLETED
      };

      mockedFs.readFile
        .mockResolvedValueOnce(JSON.stringify(mockIndex))
        .mockResolvedValueOnce(JSON.stringify(mockMetadata));

      const recordings = await fileManager.getRecordingsByStatus(TranscriptionStatus.PROCESSING);

      expect(recordings).toHaveLength(0);
    });
  });
});