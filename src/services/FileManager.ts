import * as fs from 'fs/promises';
import * as path from 'path';
import { 
  RecordingEntry, 
  RecordingMetadata, 
  TranscriptData, 
  TranscriptionResult, 
  ExportFormat,
  TranscriptionStatus,
  TranscriptionLanguage,
  validateRecordingMetadata, 
  validateTranscriptData, 
  validateRecordingEntry 
} from '../types';

export interface RecordingFilter {
  language?: TranscriptionLanguage;
  transcriptionStatus?: TranscriptionStatus;
  dateFrom?: Date;
  dateTo?: Date;
  searchText?: string;
  hasTranscript?: boolean;
}

export interface FileManagerInterface {
  saveRecording(audioData: Buffer): Promise<string>;
  saveTranscript(transcriptData: TranscriptionResult, audioFilePath: string): Promise<string>;
  getRecordings(filter?: RecordingFilter): Promise<RecordingEntry[]>;
  deleteRecording(id: string): Promise<void>;
  exportTranscript(id: string, format: ExportFormat, exportPath?: string): Promise<string>;
  deleteMultipleRecordings(ids: string[]): Promise<{ successful: string[]; failed: { id: string; error: string }[] }>;
  exportMultipleTranscripts(recordingIds: string[], format: ExportFormat, exportDir?: string): Promise<{ successful: string[]; failed: { id: string; error: string }[] }>;
  checkStorageSpace(): Promise<{ isLowSpace: boolean; availableBytes: number; usedBytes: number; warningMessage?: string; recommendedCleanup?: RecordingEntry[] }>;
  cleanupOldRecordings(options: { olderThanDays?: number; keepMostRecent?: number; dryRun?: boolean }): Promise<{ recordingsToDelete: RecordingEntry[]; totalSizeToFree: number; deletedRecordings?: string[] }>;
  cleanupOrphanedFiles(): Promise<{ orphanedDirectories: string[]; cleanedUp: string[]; errors: string[] }>;
}

export class FileManager implements FileManagerInterface {
  private recordingsDir: string;
  private indexFilePath: string;

  constructor(recordingsDir?: string) {
    // Default to recordings directory in user's documents or app data
    this.recordingsDir = recordingsDir || path.join(process.cwd(), 'recordings');
    this.indexFilePath = path.join(this.recordingsDir, 'index.json');
  }

  /**
   * Initialize the file manager by creating necessary directories
   */
  async initialize(): Promise<void> {
    try {
      await fs.mkdir(this.recordingsDir, { recursive: true });
      
      // Create index file if it doesn't exist
      try {
        await fs.access(this.indexFilePath);
      } catch {
        await this.saveIndex([]);
      }
    } catch (error) {
      throw new Error(`Failed to initialize FileManager: ${error instanceof Error ? error.message : String(error)}`);
    }
  }

  /**
   * Save audio recording data to disk
   */
  async saveRecording(audioData: Buffer): Promise<string> {
    const timestamp = new Date();
    const recordingId = this.generateRecordingId(timestamp);
    const recordingDir = path.join(this.recordingsDir, recordingId);
    
    try {
      // Create recording directory
      await fs.mkdir(recordingDir, { recursive: true });
      
      // Save audio file
      const audioFilePath = path.join(recordingDir, 'audio.wav');
      await fs.writeFile(audioFilePath, audioData);
      
      // Create metadata
      const metadata: RecordingMetadata = {
        id: recordingId,
        timestamp: timestamp.toISOString(),
        duration: 0, // Will be updated when audio processing is complete
        sampleRate: 44100, // Default values, should be updated with actual audio properties
        channels: 2,
        bitDepth: 16,
        fileSize: audioData.length,
        transcriptionStatus: TranscriptionStatus.PENDING
      };
      
      // Save metadata
      const metadataPath = path.join(recordingDir, 'metadata.json');
      await fs.writeFile(metadataPath, JSON.stringify(metadata, null, 2));
      
      // Update index
      await this.updateIndex(recordingId, audioFilePath);
      
      return audioFilePath;
    } catch (error) {
      throw new Error(`Failed to save recording: ${error instanceof Error ? error.message : String(error)}`);
    }
  }

  /**
   * Save transcript data for a recording
   */
  async saveTranscript(transcriptData: TranscriptionResult, audioFilePath: string): Promise<string> {
    try {
      const recordingDir = path.dirname(audioFilePath);
      const recordingId = path.basename(recordingDir);
      
      // Create transcript data structure
      const transcript: TranscriptData = {
        recordingId,
        language: transcriptData.language,
        model: 'whisper.cpp', // Default model name
        confidence: transcriptData.confidence,
        processingTime: 0, // Should be provided by transcription service
        fullText: transcriptData.text,
        segments: transcriptData.segments,
        createdAt: new Date().toISOString()
      };
      
      // Validate transcript data
      validateTranscriptData(transcript);
      
      // Save transcript file
      const transcriptPath = path.join(recordingDir, 'transcript.json');
      await fs.writeFile(transcriptPath, JSON.stringify(transcript, null, 2));
      
      // Update metadata to mark transcription as completed
      await this.updateRecordingMetadata(recordingId, {
        transcriptionStatus: TranscriptionStatus.COMPLETED,
        transcriptionLanguage: transcriptData.language as any
      });
      
      return transcriptPath;
    } catch (error) {
      throw new Error(`Failed to save transcript: ${error instanceof Error ? error.message : String(error)}`);
    }
  }

  /**
   * Get all recordings from the index with optional filtering
   */
  async getRecordings(filter?: RecordingFilter): Promise<RecordingEntry[]> {
    try {
      const index = await this.loadIndex();
      const recordings: RecordingEntry[] = [];
      
      for (const entry of index) {
        try {
          const recordingDir = path.dirname(entry.audioFilePath);
          const metadataPath = path.join(recordingDir, 'metadata.json');
          const transcriptPath = path.join(recordingDir, 'transcript.json');
          
          // Load metadata
          const metadataContent = await fs.readFile(metadataPath, 'utf-8');
          const metadata = JSON.parse(metadataContent) as RecordingMetadata;
          
          // Check if transcript exists
          let transcriptFilePath: string | undefined;
          try {
            await fs.access(transcriptPath);
            transcriptFilePath = transcriptPath;
          } catch {
            // Transcript doesn't exist
          }
          
          const recordingEntry: RecordingEntry = {
            id: metadata.id,
            timestamp: new Date(metadata.timestamp),
            duration: metadata.duration,
            audioFilePath: entry.audioFilePath,
            transcriptFilePath,
            language: metadata.transcriptionLanguage,
            title: metadata.title
          };
          
          // Validate and add to recordings
          validateRecordingEntry(recordingEntry);
          recordings.push(recordingEntry);
        } catch (error) {
          console.warn(`Failed to load recording ${entry.id}: ${error instanceof Error ? error.message : String(error)}`);
          // Continue with other recordings
        }
      }
      
      // Apply filters if provided
      let filteredRecordings = recordings;
      if (filter) {
        filteredRecordings = this.applyRecordingFilters(recordings, filter);
      }
      
      // Sort by timestamp (newest first)
      return filteredRecordings.sort((a, b) => b.timestamp.getTime() - a.timestamp.getTime());
    } catch (error) {
      throw new Error(`Failed to get recordings: ${error instanceof Error ? error.message : String(error)}`);
    }
  }

  /**
   * Delete a recording and all associated files
   */
  async deleteRecording(id: string): Promise<void> {
    try {
      const recordings = await this.loadIndex();
      const recording = recordings.find(r => r.id === id);
      
      if (!recording) {
        throw new Error(`Recording with id ${id} not found`);
      }
      
      const recordingDir = path.dirname(recording.audioFilePath);
      
      // Remove the entire recording directory
      await fs.rm(recordingDir, { recursive: true, force: true });
      
      // Update index to remove the recording
      const updatedRecordings = recordings.filter(r => r.id !== id);
      await this.saveIndex(updatedRecordings);
    } catch (error) {
      throw new Error(`Failed to delete recording: ${error instanceof Error ? error.message : String(error)}`);
    }
  }

  /**
   * Delete multiple recordings at once
   */
  async deleteMultipleRecordings(ids: string[]): Promise<{
    successful: string[];
    failed: { id: string; error: string }[];
  }> {
    const successful: string[] = [];
    const failed: { id: string; error: string }[] = [];
    
    for (const id of ids) {
      try {
        await this.deleteRecording(id);
        successful.push(id);
      } catch (error) {
        failed.push({
          id,
          error: error instanceof Error ? error.message : String(error)
        });
      }
    }
    
    return { successful, failed };
  }

  /**
   * Verify and clean up orphaned files (files without proper index entries)
   */
  async cleanupOrphanedFiles(): Promise<{
    orphanedDirectories: string[];
    cleanedUp: string[];
    errors: string[];
  }> {
    try {
      const orphanedDirectories: string[] = [];
      const cleanedUp: string[] = [];
      const errors: string[] = [];
      
      // Get all directories in recordings folder
      const entries = await fs.readdir(this.recordingsDir, { withFileTypes: true });
      const directories = entries.filter(entry => entry.isDirectory()).map(entry => entry.name);
      
      // Get valid recording IDs from index
      const index = await this.loadIndex();
      const validIds = new Set(index.map(r => r.id));
      
      // Check each directory
      for (const dirName of directories) {
        if (!validIds.has(dirName)) {
          const dirPath = path.join(this.recordingsDir, dirName);
          orphanedDirectories.push(dirPath);
          
          try {
            // Verify it's actually a recording directory by checking for expected files
            const dirContents = await fs.readdir(dirPath);
            const hasAudioFile = dirContents.some(file => file.endsWith('.wav') || file.endsWith('.mp3'));
            const hasMetadata = dirContents.includes('metadata.json');
            
            if (hasAudioFile || hasMetadata) {
              // This looks like a recording directory, remove it
              await fs.rm(dirPath, { recursive: true, force: true });
              cleanedUp.push(dirPath);
            }
          } catch (error) {
            errors.push(`Failed to clean up ${dirPath}: ${error instanceof Error ? error.message : String(error)}`);
          }
        }
      }
      
      return { orphanedDirectories, cleanedUp, errors };
    } catch (error) {
      throw new Error(`Failed to cleanup orphaned files: ${error instanceof Error ? error.message : String(error)}`);
    }
  }

  /**
   * Export transcript in specified format
   */
  async exportTranscript(id: string, format: ExportFormat, exportPath?: string): Promise<string> {
    try {
      const recordings = await this.loadIndex();
      const recording = recordings.find(r => r.id === id);
      
      if (!recording) {
        throw new Error(`Recording with id ${id} not found`);
      }
      
      const recordingDir = path.dirname(recording.audioFilePath);
      const transcriptPath = path.join(recordingDir, 'transcript.json');
      
      // Check if transcript exists
      try {
        await fs.access(transcriptPath);
      } catch {
        throw new Error(`Transcript not found for recording ${id}`);
      }
      
      // Load transcript data
      const transcriptContent = await fs.readFile(transcriptPath, 'utf-8');
      const transcript = JSON.parse(transcriptContent) as TranscriptData;
      
      // Generate export filename and path
      const timestamp = new Date(transcript.createdAt).toISOString().replace(/[:.]/g, '-');
      const exportFileName = `transcript_${id}_${timestamp}.${format}`;
      const finalExportPath = exportPath || path.join(recordingDir, exportFileName);
      
      if (format === ExportFormat.TXT) {
        // Export as plain text with timestamps
        let textContent = `Transcript for Recording: ${id}\n`;
        textContent += `Created: ${new Date(transcript.createdAt).toLocaleString()}\n`;
        textContent += `Language: ${transcript.language}\n`;
        textContent += `Confidence: ${(transcript.confidence * 100).toFixed(1)}%\n`;
        textContent += `\n--- TRANSCRIPT ---\n\n`;
        textContent += transcript.fullText;
        
        // Add segment information if available
        if (transcript.segments && transcript.segments.length > 0) {
          textContent += `\n\n--- SEGMENTS ---\n\n`;
          transcript.segments.forEach((segment, index) => {
            const startTime = this.formatTime(segment.start);
            const endTime = this.formatTime(segment.end);
            textContent += `[${startTime} - ${endTime}] ${segment.text}\n`;
          });
        }
        
        await fs.writeFile(finalExportPath, textContent, 'utf-8');
      } else if (format === ExportFormat.JSON) {
        // Export as formatted JSON with additional metadata
        const exportData = {
          ...transcript,
          exportedAt: new Date().toISOString(),
          exportFormat: format
        };
        await fs.writeFile(finalExportPath, JSON.stringify(exportData, null, 2), 'utf-8');
      } else {
        throw new Error(`Unsupported export format: ${format}`);
      }
      
      return finalExportPath;
    } catch (error) {
      throw new Error(`Failed to export transcript: ${error instanceof Error ? error.message : String(error)}`);
    }
  }

  /**
   * Export multiple transcripts at once
   */
  async exportMultipleTranscripts(
    recordingIds: string[], 
    format: ExportFormat, 
    exportDir?: string
  ): Promise<{ successful: string[]; failed: { id: string; error: string }[] }> {
    const successful: string[] = [];
    const failed: { id: string; error: string }[] = [];
    
    for (const id of recordingIds) {
      try {
        const exportPath = exportDir ? path.join(exportDir, `transcript_${id}.${format}`) : undefined;
        const resultPath = await this.exportTranscript(id, format, exportPath);
        successful.push(resultPath);
      } catch (error) {
        failed.push({
          id,
          error: error instanceof Error ? error.message : String(error)
        });
      }
    }
    
    return { successful, failed };
  }

  /**
   * Update recording metadata
   */
  private async updateRecordingMetadata(id: string, updates: Partial<RecordingMetadata>): Promise<void> {
    try {
      const recordings = await this.loadIndex();
      const recording = recordings.find(r => r.id === id);
      
      if (!recording) {
        throw new Error(`Recording with id ${id} not found`);
      }
      
      const recordingDir = path.dirname(recording.audioFilePath);
      const metadataPath = path.join(recordingDir, 'metadata.json');
      
      // Load current metadata
      const metadataContent = await fs.readFile(metadataPath, 'utf-8');
      const metadata = JSON.parse(metadataContent) as RecordingMetadata;
      
      // Apply updates
      const updatedMetadata = { ...metadata, ...updates };
      
      // Validate updated metadata
      validateRecordingMetadata(updatedMetadata);
      
      // Save updated metadata
      await fs.writeFile(metadataPath, JSON.stringify(updatedMetadata, null, 2));
    } catch (error) {
      throw new Error(`Failed to update recording metadata: ${error instanceof Error ? error.message : String(error)}`);
    }
  }

  /**
   * Generate a unique recording ID based on timestamp
   */
  private generateRecordingId(timestamp: Date): string {
    return timestamp.toISOString()
      .replace(/[:.]/g, '-')
      .replace('T', '_')
      .replace('Z', '')
      .replace(/000$/, '000');
  }

  /**
   * Load the recordings index
   */
  private async loadIndex(): Promise<Array<{ id: string; audioFilePath: string }>> {
    try {
      const content = await fs.readFile(this.indexFilePath, 'utf-8');
      return JSON.parse(content);
    } catch (error) {
      // If index doesn't exist or is corrupted, return empty array
      return [];
    }
  }

  /**
   * Save the recordings index
   */
  private async saveIndex(recordings: Array<{ id: string; audioFilePath: string }>): Promise<void> {
    await fs.writeFile(this.indexFilePath, JSON.stringify(recordings, null, 2));
  }

  /**
   * Update the index with a new recording
   */
  private async updateIndex(id: string, audioFilePath: string): Promise<void> {
    const recordings = await this.loadIndex();
    recordings.push({ id, audioFilePath });
    await this.saveIndex(recordings);
  }

  /**
   * Get the recordings directory path
   */
  getRecordingsDirectory(): string {
    return this.recordingsDir;
  }

  /**
   * Set a custom recordings directory
   */
  setRecordingsDirectory(dir: string): void {
    this.recordingsDir = dir;
    this.indexFilePath = path.join(this.recordingsDir, 'index.json');
  }

  /**
   * Get recording by ID
   */
  async getRecordingById(id: string): Promise<RecordingEntry | null> {
    try {
      const recordings = await this.getRecordings();
      return recordings.find(r => r.id === id) || null;
    } catch (error) {
      throw new Error(`Failed to get recording by ID: ${error instanceof Error ? error.message : String(error)}`);
    }
  }

  /**
   * Get storage statistics
   */
  async getStorageStats(): Promise<{ totalRecordings: number; totalSize: number; totalDuration: number }> {
    try {
      const recordings = await this.getRecordings();
      let totalSize = 0;
      let totalDuration = 0;

      for (const recording of recordings) {
        try {
          const stats = await fs.stat(recording.audioFilePath);
          totalSize += stats.size;
          totalDuration += recording.duration;
        } catch (error) {
          console.warn(`Failed to get stats for recording ${recording.id}: ${error instanceof Error ? error.message : String(error)}`);
        }
      }

      return {
        totalRecordings: recordings.length,
        totalSize,
        totalDuration
      };
    } catch (error) {
      throw new Error(`Failed to get storage stats: ${error instanceof Error ? error.message : String(error)}`);
    }
  }

  /**
   * Get available disk space for the recordings directory
   */
  async getAvailableSpace(): Promise<number> {
    try {
      const stats = await fs.statfs(this.recordingsDir);
      return stats.bavail * stats.bsize;
    } catch (error) {
      // Fallback: try to get stats from parent directory if recordings dir doesn't exist
      try {
        const parentDir = path.dirname(this.recordingsDir);
        const stats = await fs.statfs(parentDir);
        return stats.bavail * stats.bsize;
      } catch (fallbackError) {
        throw new Error(`Failed to get available space: ${error instanceof Error ? error.message : String(error)}`);
      }
    }
  }

  /**
   * Check if storage space is running low and return cleanup recommendations
   */
  async checkStorageSpace(): Promise<{
    isLowSpace: boolean;
    availableBytes: number;
    usedBytes: number;
    warningMessage?: string;
    recommendedCleanup?: RecordingEntry[];
  }> {
    try {
      const availableBytes = await this.getAvailableSpace();
      const storageStats = await this.getStorageStats();
      const usedBytes = storageStats.totalSize;
      
      // Consider low space if less than 1GB available or if used space is more than 80% of available
      const lowSpaceThreshold = 1024 * 1024 * 1024; // 1GB
      const isLowSpace = availableBytes < lowSpaceThreshold;
      
      let warningMessage: string | undefined;
      let recommendedCleanup: RecordingEntry[] | undefined;
      
      if (isLowSpace) {
        warningMessage = `Storage space is running low. Only ${this.formatBytes(availableBytes)} available.`;
        
        // Get oldest recordings for cleanup recommendations
        const recordings = await this.getRecordings();
        recommendedCleanup = recordings
          .sort((a, b) => a.timestamp.getTime() - b.timestamp.getTime()) // Oldest first
          .slice(0, Math.ceil(recordings.length * 0.2)); // Recommend cleaning up oldest 20%
      }
      
      return {
        isLowSpace,
        availableBytes,
        usedBytes,
        warningMessage,
        recommendedCleanup
      };
    } catch (error) {
      throw new Error(`Failed to check storage space: ${error instanceof Error ? error.message : String(error)}`);
    }
  }

  /**
   * Clean up old recordings based on age or count
   */
  async cleanupOldRecordings(options: {
    olderThanDays?: number;
    keepMostRecent?: number;
    dryRun?: boolean;
  }): Promise<{
    recordingsToDelete: RecordingEntry[];
    totalSizeToFree: number;
    deletedRecordings?: string[];
  }> {
    try {
      const recordings = await this.getRecordings();
      let recordingsToDelete: RecordingEntry[] = [];
      
      if (options.olderThanDays) {
        const cutoffDate = new Date();
        cutoffDate.setDate(cutoffDate.getDate() - options.olderThanDays);
        
        recordingsToDelete = recordings.filter(r => r.timestamp < cutoffDate);
      }
      
      if (options.keepMostRecent) {
        const sortedRecordings = recordings.sort((a, b) => b.timestamp.getTime() - a.timestamp.getTime());
        const toDelete = sortedRecordings.slice(options.keepMostRecent);
        
        // If both criteria are specified, take the intersection
        if (options.olderThanDays) {
          recordingsToDelete = recordingsToDelete.filter(r => 
            toDelete.some(td => td.id === r.id)
          );
        } else {
          recordingsToDelete = toDelete;
        }
      }
      
      // Calculate total size to free
      let totalSizeToFree = 0;
      for (const recording of recordingsToDelete) {
        try {
          const stats = await fs.stat(recording.audioFilePath);
          totalSizeToFree += stats.size;
          
          // Add transcript file size if it exists
          if (recording.transcriptFilePath) {
            try {
              const transcriptStats = await fs.stat(recording.transcriptFilePath);
              totalSizeToFree += transcriptStats.size;
            } catch {
              // Transcript file might not exist
            }
          }
        } catch (error) {
          console.warn(`Failed to get size for recording ${recording.id}: ${error instanceof Error ? error.message : String(error)}`);
        }
      }
      
      const result = {
        recordingsToDelete,
        totalSizeToFree,
        deletedRecordings: undefined as string[] | undefined
      };
      
      // If not a dry run, actually delete the recordings
      if (!options.dryRun) {
        const deletedRecordings: string[] = [];
        
        for (const recording of recordingsToDelete) {
          try {
            await this.deleteRecording(recording.id);
            deletedRecordings.push(recording.id);
          } catch (error) {
            console.error(`Failed to delete recording ${recording.id}: ${error instanceof Error ? error.message : String(error)}`);
          }
        }
        
        result.deletedRecordings = deletedRecordings;
      }
      
      return result;
    } catch (error) {
      throw new Error(`Failed to cleanup old recordings: ${error instanceof Error ? error.message : String(error)}`);
    }
  }

  /**
   * Format bytes to human readable string
   */
  private formatBytes(bytes: number): string {
    const units = ['B', 'KB', 'MB', 'GB', 'TB'];
    let size = bytes;
    let unitIndex = 0;
    
    while (size >= 1024 && unitIndex < units.length - 1) {
      size /= 1024;
      unitIndex++;
    }
    
    return `${size.toFixed(1)} ${units[unitIndex]}`;
  }

  /**
   * Format time in seconds to MM:SS format
   */
  private formatTime(seconds: number): string {
    const minutes = Math.floor(seconds / 60);
    const remainingSeconds = Math.floor(seconds % 60);
    return `${minutes.toString().padStart(2, '0')}:${remainingSeconds.toString().padStart(2, '0')}`;
  }

  /**
   * Update recording title
   */
  async updateRecordingTitle(id: string, title: string): Promise<void> {
    try {
      await this.updateRecordingMetadata(id, { title });
    } catch (error) {
      throw new Error(`Failed to update recording title: ${error instanceof Error ? error.message : String(error)}`);
    }
  }

  /**
   * Update recording duration (typically called after audio processing)
   */
  async updateRecordingDuration(id: string, duration: number): Promise<void> {
    try {
      await this.updateRecordingMetadata(id, { duration });
    } catch (error) {
      throw new Error(`Failed to update recording duration: ${error instanceof Error ? error.message : String(error)}`);
    }
  }

  /**
   * Apply filters to recordings list
   */
  private applyRecordingFilters(recordings: RecordingEntry[], filter: RecordingFilter): RecordingEntry[] {
    return recordings.filter(recording => {
      // Language filter
      if (filter.language && recording.language !== filter.language) {
        return false;
      }

      // Date range filter
      if (filter.dateFrom && recording.timestamp < filter.dateFrom) {
        return false;
      }
      if (filter.dateTo && recording.timestamp > filter.dateTo) {
        return false;
      }

      // Transcript existence filter
      if (filter.hasTranscript !== undefined) {
        const hasTranscript = !!recording.transcriptFilePath;
        if (filter.hasTranscript !== hasTranscript) {
          return false;
        }
      }

      // Text search filter (searches in title)
      if (filter.searchText && recording.title) {
        const searchLower = filter.searchText.toLowerCase();
        const titleLower = recording.title.toLowerCase();
        if (!titleLower.includes(searchLower)) {
          return false;
        }
      }

      return true;
    });
  }

  /**
   * Get recordings by transcription status (requires loading metadata)
   */
  async getRecordingsByStatus(status: TranscriptionStatus): Promise<RecordingEntry[]> {
    try {
      const index = await this.loadIndex();
      const recordings: RecordingEntry[] = [];
      
      for (const entry of index) {
        try {
          const recordingDir = path.dirname(entry.audioFilePath);
          const metadataPath = path.join(recordingDir, 'metadata.json');
          
          // Load metadata
          const metadataContent = await fs.readFile(metadataPath, 'utf-8');
          const metadata = JSON.parse(metadataContent) as RecordingMetadata;
          
          // Only include recordings with matching status
          if (metadata.transcriptionStatus === status) {
            const transcriptPath = path.join(recordingDir, 'transcript.json');
            
            // Check if transcript exists
            let transcriptFilePath: string | undefined;
            try {
              await fs.access(transcriptPath);
              transcriptFilePath = transcriptPath;
            } catch {
              // Transcript doesn't exist
            }
            
            const recordingEntry: RecordingEntry = {
              id: metadata.id,
              timestamp: new Date(metadata.timestamp),
              duration: metadata.duration,
              audioFilePath: entry.audioFilePath,
              transcriptFilePath,
              language: metadata.transcriptionLanguage,
              title: metadata.title
            };
            
            validateRecordingEntry(recordingEntry);
            recordings.push(recordingEntry);
          }
        } catch (error) {
          console.warn(`Failed to load recording ${entry.id}: ${error instanceof Error ? error.message : String(error)}`);
        }
      }
      
      return recordings.sort((a, b) => b.timestamp.getTime() - a.timestamp.getTime());
    } catch (error) {
      throw new Error(`Failed to get recordings by status: ${error instanceof Error ? error.message : String(error)}`);
    }
  }
}