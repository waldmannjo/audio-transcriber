import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import * as fs from 'fs/promises';
import * as path from 'path';
import { FileManager } from './FileManager';
import { ExportFormat, TranscriptionStatus, TranscriptionLanguage } from '../types';

// Mock fs module
vi.mock('fs/promises');
const mockFs = vi.mocked(fs);

describe('FileManager - Cleanup and Export Functionality', () => {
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

  describe('Storage Space Monitoring', () => {
    it('should get available disk space', async () => {
      const mockStats = {
        bavail: 1000000, // Available blocks
        bsize: 4096      // Block size
      };
      
      mockFs.statfs.mockResolvedValue(mockStats as any);
      
      const availableSpace = await fileManager.getAvailableSpace();
      
      expect(availableSpace).toBe(1000000 * 4096);
      expect(mockFs.statfs).toHaveBeenCalledWith(testRecordingsDir);
    });

    it('should fallback to parent directory if recordings dir does not exist', async () => {
      const mockStats = {
        bavail: 500000,
        bsize: 4096
      };
      
      mockFs.statfs
        .mockRejectedValueOnce(new Error('Directory not found'))
        .mockResolvedValueOnce(mockStats as any);
      
      const availableSpace = await fileManager.getAvailableSpace();
      
      expect(availableSpace).toBe(500000 * 4096);
      expect(mockFs.statfs).toHaveBeenCalledWith(testRecordingsDir);
      expect(mockFs.statfs).toHaveBeenCalledWith(path.dirname(testRecordingsDir));
    });

    it('should check storage space and identify low space condition', async () => {
      const mockStats = {
        bavail: 100000, // Less than 1GB available
        bsize: 4096
      };
      
      mockFs.statfs.mockResolvedValue(mockStats as any);
      
      // Mock getRecordings to return some test recordings
      const mockRecordings = [
        {
          id: 'recording1',
          timestamp: new Date('2024-01-01'),
          duration: 300,
          audioFilePath: '/test/recordings/recording1/audio.wav'
        },
        {
          id: 'recording2', 
          timestamp: new Date('2024-01-02'),
          duration: 600,
          audioFilePath: '/test/recordings/recording2/audio.wav'
        }
      ];
      
      vi.spyOn(fileManager, 'getRecordings').mockResolvedValue(mockRecordings as any);
      vi.spyOn(fileManager, 'getStorageStats').mockResolvedValue({
        totalRecordings: 2,
        totalSize: 50000000, // 50MB
        totalDuration: 900
      });
      
      const result = await fileManager.checkStorageSpace();
      
      expect(result.isLowSpace).toBe(true);
      expect(result.warningMessage).toContain('Storage space is running low');
      expect(result.recommendedCleanup).toHaveLength(1); // 20% of 2 recordings = 1
      expect(result.recommendedCleanup![0].id).toBe('recording1'); // Oldest first
    });

    it('should not flag low space when sufficient space is available', async () => {
      const mockStats = {
        bavail: 1000000000, // More than 1GB available
        bsize: 4096
      };
      
      mockFs.statfs.mockResolvedValue(mockStats as any);
      vi.spyOn(fileManager, 'getStorageStats').mockResolvedValue({
        totalRecordings: 2,
        totalSize: 50000000,
        totalDuration: 900
      });
      
      const result = await fileManager.checkStorageSpace();
      
      expect(result.isLowSpace).toBe(false);
      expect(result.warningMessage).toBeUndefined();
      expect(result.recommendedCleanup).toBeUndefined();
    });
  });

  describe('Cleanup Old Recordings', () => {
    it('should identify recordings older than specified days', async () => {
      const oldDate = new Date();
      oldDate.setDate(oldDate.getDate() - 10); // 10 days ago
      
      const recentDate = new Date();
      recentDate.setDate(recentDate.getDate() - 2); // 2 days ago
      
      const mockRecordings = [
        {
          id: 'old-recording',
          timestamp: oldDate,
          duration: 300,
          audioFilePath: '/test/recordings/old-recording/audio.wav'
        },
        {
          id: 'recent-recording',
          timestamp: recentDate,
          duration: 600,
          audioFilePath: '/test/recordings/recent-recording/audio.wav'
        }
      ];
      
      vi.spyOn(fileManager, 'getRecordings').mockResolvedValue(mockRecordings as any);
      mockFs.stat.mockResolvedValue({ size: 1000000 } as any);
      
      const result = await fileManager.cleanupOldRecordings({
        olderThanDays: 7,
        dryRun: true
      });
      
      expect(result.recordingsToDelete).toHaveLength(1);
      expect(result.recordingsToDelete[0].id).toBe('old-recording');
      expect(result.totalSizeToFree).toBe(1000000);
      expect(result.deletedRecordings).toBeUndefined(); // Dry run
    });

    it('should keep only the most recent recordings', async () => {
      const mockRecordings = [
        {
          id: 'recording1',
          timestamp: new Date('2024-01-01'),
          duration: 300,
          audioFilePath: '/test/recordings/recording1/audio.wav'
        },
        {
          id: 'recording2',
          timestamp: new Date('2024-01-02'),
          duration: 600,
          audioFilePath: '/test/recordings/recording2/audio.wav'
        },
        {
          id: 'recording3',
          timestamp: new Date('2024-01-03'),
          duration: 400,
          audioFilePath: '/test/recordings/recording3/audio.wav'
        }
      ];
      
      vi.spyOn(fileManager, 'getRecordings').mockResolvedValue(mockRecordings as any);
      mockFs.stat.mockResolvedValue({ size: 1000000 } as any);
      
      const result = await fileManager.cleanupOldRecordings({
        keepMostRecent: 2,
        dryRun: true
      });
      
      expect(result.recordingsToDelete).toHaveLength(1);
      expect(result.recordingsToDelete[0].id).toBe('recording1'); // Oldest
    });

    it('should actually delete recordings when not in dry run mode', async () => {
      const mockRecordings = [
        {
          id: 'old-recording',
          timestamp: new Date('2024-01-01'),
          duration: 300,
          audioFilePath: '/test/recordings/old-recording/audio.wav'
        }
      ];
      
      vi.spyOn(fileManager, 'getRecordings').mockResolvedValue(mockRecordings as any);
      vi.spyOn(fileManager, 'deleteRecording').mockResolvedValue();
      mockFs.stat.mockResolvedValue({ size: 1000000 } as any);
      
      const result = await fileManager.cleanupOldRecordings({
        olderThanDays: 7,
        dryRun: false
      });
      
      expect(fileManager.deleteRecording).toHaveBeenCalledWith('old-recording');
      expect(result.deletedRecordings).toEqual(['old-recording']);
    });
  });

  describe('Multiple Recording Operations', () => {
    it('should delete multiple recordings successfully', async () => {
      vi.spyOn(fileManager, 'deleteRecording')
        .mockResolvedValueOnce()
        .mockResolvedValueOnce();
      
      const result = await fileManager.deleteMultipleRecordings(['rec1', 'rec2']);
      
      expect(result.successful).toEqual(['rec1', 'rec2']);
      expect(result.failed).toHaveLength(0);
      expect(fileManager.deleteRecording).toHaveBeenCalledTimes(2);
    });

    it('should handle partial failures when deleting multiple recordings', async () => {
      vi.spyOn(fileManager, 'deleteRecording')
        .mockResolvedValueOnce()
        .mockRejectedValueOnce(new Error('Delete failed'));
      
      const result = await fileManager.deleteMultipleRecordings(['rec1', 'rec2']);
      
      expect(result.successful).toEqual(['rec1']);
      expect(result.failed).toHaveLength(1);
      expect(result.failed[0]).toEqual({
        id: 'rec2',
        error: 'Delete failed'
      });
    });
  });

  describe('Orphaned Files Cleanup', () => {
    it('should identify and clean up orphaned directories', async () => {
      const mockDirEntries = [
        { name: 'valid-recording', isDirectory: () => true },
        { name: 'orphaned-recording', isDirectory: () => true },
        { name: 'some-file.txt', isDirectory: () => false }
      ];
      
      const mockIndex = [
        { id: 'valid-recording', audioFilePath: '/test/recordings/valid-recording/audio.wav' }
      ];
      
      mockFs.readdir.mockResolvedValueOnce(mockDirEntries as any);
      vi.spyOn(fileManager as any, 'loadIndex').mockResolvedValue(mockIndex);
      
      // Mock directory contents for orphaned directory
      mockFs.readdir.mockResolvedValueOnce(['audio.wav', 'metadata.json']);
      mockFs.rm.mockResolvedValue();
      
      const result = await fileManager.cleanupOrphanedFiles();
      
      // The path should be constructed correctly
      const expectedPath = path.join(testRecordingsDir, 'orphaned-recording');
      expect(result.orphanedDirectories).toContain(expectedPath);
      expect(result.cleanedUp).toContain(expectedPath);
      expect(result.errors).toHaveLength(0);
      expect(mockFs.rm).toHaveBeenCalledWith(expectedPath, { recursive: true, force: true });
    });

    it('should handle errors during orphaned file cleanup', async () => {
      const mockDirEntries = [
        { name: 'orphaned-recording', isDirectory: () => true }
      ];
      
      mockFs.readdir.mockResolvedValueOnce(mockDirEntries as any);
      vi.spyOn(fileManager as any, 'loadIndex').mockResolvedValue([]);
      
      mockFs.readdir.mockResolvedValueOnce(['audio.wav']);
      mockFs.rm.mockRejectedValue(new Error('Permission denied'));
      
      const result = await fileManager.cleanupOrphanedFiles();
      
      expect(result.errors).toHaveLength(1);
      expect(result.errors[0]).toContain('Permission denied');
    });
  });
});