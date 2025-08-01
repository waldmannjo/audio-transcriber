import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import * as fs from 'fs/promises';
import * as path from 'path';
import { FileManager } from './FileManager';
import { ExportFormat, TranscriptData } from '../types';

// Mock fs module
vi.mock('fs/promises');
const mockFs = vi.mocked(fs);

describe('FileManager - Export Functionality', () => {
  let fileManager: FileManager;
  let testRecordingsDir: string;

  beforeEach(() => {
    testRecordingsDir = '/test/recordings';
    fileManager = new FileManager(testRecordingsDir);
    vi.clearAllMocks();
  });

  afterEach(() => {
    vi.resetAllMocks();
  });

  describe('Enhanced Export Transcript', () => {
    const mockTranscriptData: TranscriptData = {
      recordingId: 'test-recording',
      language: 'en',
      model: 'whisper.cpp',
      confidence: 0.95,
      processingTime: 120,
      fullText: 'This is a test transcript with multiple sentences. It contains various words and phrases.',
      segments: [
        {
          start: 0,
          end: 5.5,
          text: 'This is a test transcript',
          confidence: 0.98
        },
        {
          start: 5.5,
          end: 12.0,
          text: 'with multiple sentences.',
          confidence: 0.92
        }
      ],
      createdAt: '2024-01-15T10:30:00.000Z'
    };

    beforeEach(() => {
      const mockIndex = [
        { id: 'test-recording', audioFilePath: '/test/recordings/test-recording/audio.wav' }
      ];
      
      vi.spyOn(fileManager as any, 'loadIndex').mockResolvedValue(mockIndex);
      mockFs.access.mockResolvedValue();
      mockFs.readFile.mockResolvedValue(JSON.stringify(mockTranscriptData));
      mockFs.writeFile.mockResolvedValue();
    });

    it('should export transcript as enhanced TXT format with timestamps and segments', async () => {
      const exportPath = await fileManager.exportTranscript('test-recording', ExportFormat.TXT);
      
      expect(mockFs.writeFile).toHaveBeenCalled();
      const writeCall = mockFs.writeFile.mock.calls[0];
      const content = writeCall[1] as string;
      
      expect(content).toContain('Transcript for Recording: test-recording');
      expect(content).toContain('Language: en');
      expect(content).toContain('Confidence: 95.0%');
      expect(content).toContain('--- TRANSCRIPT ---');
      expect(content).toContain(mockTranscriptData.fullText);
      expect(content).toContain('--- SEGMENTS ---');
      expect(content).toContain('[00:00 - 00:05] This is a test transcript');
      expect(content).toContain('[00:05 - 00:12] with multiple sentences.');
      
      expect(exportPath).toContain('transcript_test-recording_');
      expect(exportPath.endsWith('.txt')).toBe(true);
    });

    it('should export transcript as enhanced JSON format with metadata', async () => {
      const exportPath = await fileManager.exportTranscript('test-recording', ExportFormat.JSON);
      
      expect(mockFs.writeFile).toHaveBeenCalled();
      const writeCall = mockFs.writeFile.mock.calls[0];
      const content = writeCall[1] as string;
      const exportedData = JSON.parse(content);
      
      expect(exportedData).toMatchObject(mockTranscriptData);
      expect(exportedData.exportedAt).toBeDefined();
      expect(exportedData.exportFormat).toBe('json');
      
      expect(exportPath).toContain('transcript_test-recording_');
      expect(exportPath.endsWith('.json')).toBe(true);
    });

    it('should use custom export path when provided', async () => {
      const customPath = '/custom/export/path/my-transcript.txt';
      
      const exportPath = await fileManager.exportTranscript('test-recording', ExportFormat.TXT, customPath);
      
      expect(exportPath).toBe(customPath);
      expect(mockFs.writeFile).toHaveBeenCalledWith(customPath, expect.any(String), 'utf-8');
    });

    it('should throw error when recording not found', async () => {
      vi.spyOn(fileManager as any, 'loadIndex').mockResolvedValue([]);
      
      await expect(fileManager.exportTranscript('nonexistent', ExportFormat.TXT))
        .rejects.toThrow('Recording with id nonexistent not found');
    });

    it('should throw error when transcript file does not exist', async () => {
      mockFs.access.mockRejectedValue(new Error('File not found'));
      
      await expect(fileManager.exportTranscript('test-recording', ExportFormat.TXT))
        .rejects.toThrow('Transcript not found for recording test-recording');
    });

    it('should handle transcript without segments gracefully', async () => {
      const transcriptWithoutSegments = {
        ...mockTranscriptData,
        segments: []
      };
      
      mockFs.readFile.mockResolvedValue(JSON.stringify(transcriptWithoutSegments));
      
      const exportPath = await fileManager.exportTranscript('test-recording', ExportFormat.TXT);
      
      const writeCall = mockFs.writeFile.mock.calls[0];
      const content = writeCall[1] as string;
      
      expect(content).toContain('--- TRANSCRIPT ---');
      expect(content).toContain(mockTranscriptData.fullText);
      expect(content).not.toContain('--- SEGMENTS ---'); // Section not present when no segments
    });
  });

  describe('Multiple Transcript Export', () => {
    beforeEach(() => {
      vi.spyOn(fileManager, 'exportTranscript')
        .mockResolvedValueOnce('/path/to/transcript1.txt')
        .mockResolvedValueOnce('/path/to/transcript2.txt')
        .mockRejectedValueOnce(new Error('Export failed'));
    });

    it('should export multiple transcripts successfully', async () => {
      const result = await fileManager.exportMultipleTranscripts(
        ['rec1', 'rec2'],
        ExportFormat.TXT
      );
      
      expect(result.successful).toEqual(['/path/to/transcript1.txt', '/path/to/transcript2.txt']);
      expect(result.failed).toHaveLength(0);
      expect(fileManager.exportTranscript).toHaveBeenCalledTimes(2);
    });

    it('should handle partial failures in multiple export', async () => {
      const result = await fileManager.exportMultipleTranscripts(
        ['rec1', 'rec2', 'rec3'],
        ExportFormat.JSON
      );
      
      expect(result.successful).toHaveLength(2);
      expect(result.failed).toHaveLength(1);
      expect(result.failed[0]).toEqual({
        id: 'rec3',
        error: 'Export failed'
      });
    });

    it('should use custom export directory when provided', async () => {
      const exportDir = '/custom/export/dir';
      
      await fileManager.exportMultipleTranscripts(
        ['rec1'],
        ExportFormat.TXT,
        exportDir
      );
      
      expect(fileManager.exportTranscript).toHaveBeenCalledWith(
        'rec1',
        ExportFormat.TXT,
        path.join(exportDir, 'transcript_rec1.txt')
      );
    });
  });

  describe('Time Formatting', () => {
    it('should format time correctly', () => {
      // Access private method for testing
      const formatTime = (fileManager as any).formatTime;
      
      expect(formatTime(0)).toBe('00:00');
      expect(formatTime(30)).toBe('00:30');
      expect(formatTime(65)).toBe('01:05');
      expect(formatTime(125)).toBe('02:05');
      expect(formatTime(3661)).toBe('61:01'); // Over an hour
    });
  });

  describe('Bytes Formatting', () => {
    it('should format bytes correctly', () => {
      // Access private method for testing
      const formatBytes = (fileManager as any).formatBytes;
      
      expect(formatBytes(0)).toBe('0.0 B');
      expect(formatBytes(512)).toBe('512.0 B');
      expect(formatBytes(1024)).toBe('1.0 KB');
      expect(formatBytes(1536)).toBe('1.5 KB');
      expect(formatBytes(1048576)).toBe('1.0 MB');
      expect(formatBytes(1073741824)).toBe('1.0 GB');
      expect(formatBytes(1099511627776)).toBe('1.0 TB');
    });
  });
});