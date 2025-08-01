import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import * as fs from 'fs/promises';
import * as path from 'path';
import { FileManager, RecordingFilter } from './FileManager';
import { 
  TranscriptionResult, 
  TranscriptionStatus, 
  TranscriptionLanguage, 
  ExportFormat 
} from '../types';

describe('FileManager Integration Tests', () => {
  let fileManager: FileManager;
  let testDir: string;

  beforeEach(async () => {
    // Create a temporary test directory
    testDir = path.join(process.cwd(), 'test-recordings-' + Date.now());
    fileManager = new FileManager(testDir);
    await fileManager.initialize();
  });

  afterEach(async () => {
    // Clean up test directory
    try {
      await fs.rm(testDir, { recursive: true, force: true });
    } catch (error) {
      console.warn('Failed to clean up test directory:', error);
    }
  });

  it('should perform complete recording storage and retrieval workflow', async () => {
    // 1. Save a recording
    const audioData = Buffer.from('fake audio data for testing');
    const audioFilePath = await fileManager.saveRecording(audioData);
    
    expect(audioFilePath).toContain(testDir);
    expect(audioFilePath).toMatch(/audio\.wav$/);

    // 2. Update recording duration
    const recordingId = path.basename(path.dirname(audioFilePath));
    await fileManager.updateRecordingDuration(recordingId, 125.5);

    // 3. Update recording title
    await fileManager.updateRecordingTitle(recordingId, 'Integration Test Recording');

    // 4. Get recordings and verify
    const recordings = await fileManager.getRecordings();
    expect(recordings).toHaveLength(1);
    expect(recordings[0].id).toBe(recordingId);
    expect(recordings[0].duration).toBe(125.5);
    expect(recordings[0].title).toBe('Integration Test Recording');
    expect(recordings[0].transcriptFilePath).toBeUndefined();

    // 5. Save transcript
    const transcriptData: TranscriptionResult = {
      text: 'This is a test transcription for integration testing.',
      confidence: 0.92,
      language: 'en',
      segments: [
        { start: 0, end: 5, text: 'This is a test', confidence: 0.95 },
        { start: 5, end: 10, text: 'transcription for integration testing.', confidence: 0.89 }
      ]
    };

    const transcriptPath = await fileManager.saveTranscript(transcriptData, audioFilePath);
    expect(transcriptPath).toContain('transcript.json');

    // 6. Verify transcript was saved and recording updated
    const updatedRecordings = await fileManager.getRecordings();
    expect(updatedRecordings[0].transcriptFilePath).toBe(transcriptPath);

    // 7. Test filtering
    const englishRecordings = await fileManager.getRecordings({ 
      language: TranscriptionLanguage.ENGLISH 
    });
    expect(englishRecordings).toHaveLength(1);

    const germanRecordings = await fileManager.getRecordings({ 
      language: TranscriptionLanguage.GERMAN 
    });
    expect(germanRecordings).toHaveLength(0);

    const withTranscript = await fileManager.getRecordings({ hasTranscript: true });
    expect(withTranscript).toHaveLength(1);

    const withoutTranscript = await fileManager.getRecordings({ hasTranscript: false });
    expect(withoutTranscript).toHaveLength(0);

    // 8. Test search by title
    const searchResults = await fileManager.getRecordings({ searchText: 'integration' });
    expect(searchResults).toHaveLength(1);

    const noResults = await fileManager.getRecordings({ searchText: 'nonexistent' });
    expect(noResults).toHaveLength(0);

    // 9. Test export functionality
    const txtExportPath = await fileManager.exportTranscript(recordingId, ExportFormat.TXT);
    expect(txtExportPath).toMatch(/\.txt$/);
    
    const txtContent = await fs.readFile(txtExportPath, 'utf-8');
    expect(txtContent).toContain('--- TRANSCRIPT ---');
    expect(txtContent).toContain(transcriptData.text);

    const jsonExportPath = await fileManager.exportTranscript(recordingId, ExportFormat.JSON);
    expect(jsonExportPath).toMatch(/\.json$/);
    
    const jsonContent = await fs.readFile(jsonExportPath, 'utf-8');
    const exportedTranscript = JSON.parse(jsonContent);
    expect(exportedTranscript.fullText).toBe(transcriptData.text);

    // 10. Test storage stats
    const stats = await fileManager.getStorageStats();
    expect(stats.totalRecordings).toBe(1);
    expect(stats.totalSize).toBeGreaterThan(0);
    expect(stats.totalDuration).toBe(125.5);

    // 11. Test get recording by ID
    const recordingById = await fileManager.getRecordingById(recordingId);
    expect(recordingById).toBeDefined();
    expect(recordingById!.id).toBe(recordingId);

    const nonExistentRecording = await fileManager.getRecordingById('nonexistent');
    expect(nonExistentRecording).toBeNull();

    // 12. Test get recordings by status
    const completedRecordings = await fileManager.getRecordingsByStatus(TranscriptionStatus.COMPLETED);
    expect(completedRecordings).toHaveLength(1);

    const pendingRecordings = await fileManager.getRecordingsByStatus(TranscriptionStatus.PENDING);
    expect(pendingRecordings).toHaveLength(0);

    // 13. Test deletion
    await fileManager.deleteRecording(recordingId);
    
    const recordingsAfterDeletion = await fileManager.getRecordings();
    expect(recordingsAfterDeletion).toHaveLength(0);

    // Verify files were actually deleted
    const recordingDir = path.dirname(audioFilePath);
    await expect(fs.access(recordingDir)).rejects.toThrow();
  });

  it('should handle multiple recordings with different properties', async () => {
    // Create multiple recordings with different properties
    const recordings = [
      {
        audioData: Buffer.from('english recording data'),
        title: 'English Meeting',
        language: TranscriptionLanguage.ENGLISH,
        transcript: {
          text: 'Hello everyone, welcome to the meeting.',
          confidence: 0.95,
          language: 'en',
          segments: [{ start: 0, end: 5, text: 'Hello everyone, welcome to the meeting.', confidence: 0.95 }]
        }
      },
      {
        audioData: Buffer.from('german recording data'),
        title: 'German Presentation',
        language: TranscriptionLanguage.GERMAN,
        transcript: {
          text: 'Guten Tag, willkommen zur Präsentation.',
          confidence: 0.88,
          language: 'de',
          segments: [{ start: 0, end: 5, text: 'Guten Tag, willkommen zur Präsentation.', confidence: 0.88 }]
        }
      },
      {
        audioData: Buffer.from('no transcript recording'),
        title: 'Recording Without Transcript',
        language: undefined,
        transcript: null
      }
    ];

    const recordingIds: string[] = [];

    // Save all recordings
    for (let i = 0; i < recordings.length; i++) {
      const recording = recordings[i];
      const audioFilePath = await fileManager.saveRecording(recording.audioData);
      const recordingId = path.basename(path.dirname(audioFilePath));
      recordingIds.push(recordingId);

      await fileManager.updateRecordingTitle(recordingId, recording.title);
      await fileManager.updateRecordingDuration(recordingId, (i + 1) * 60); // 60, 120, 180 seconds

      if (recording.transcript) {
        await fileManager.saveTranscript(recording.transcript, audioFilePath);
      }
    }

    // Test various filters
    const allRecordings = await fileManager.getRecordings();
    expect(allRecordings).toHaveLength(3);

    const englishRecordings = await fileManager.getRecordings({ 
      language: TranscriptionLanguage.ENGLISH 
    });
    expect(englishRecordings).toHaveLength(1);
    expect(englishRecordings[0].title).toBe('English Meeting');

    const germanRecordings = await fileManager.getRecordings({ 
      language: TranscriptionLanguage.GERMAN 
    });
    expect(germanRecordings).toHaveLength(1);
    expect(germanRecordings[0].title).toBe('German Presentation');

    const withTranscripts = await fileManager.getRecordings({ hasTranscript: true });
    expect(withTranscripts).toHaveLength(2);

    const withoutTranscripts = await fileManager.getRecordings({ hasTranscript: false });
    expect(withoutTranscripts).toHaveLength(1);
    expect(withoutTranscripts[0].title).toBe('Recording Without Transcript');

    const meetingRecordings = await fileManager.getRecordings({ searchText: 'meeting' });
    expect(meetingRecordings).toHaveLength(1);

    // Test storage stats
    const stats = await fileManager.getStorageStats();
    expect(stats.totalRecordings).toBe(3);
    expect(stats.totalDuration).toBe(360); // 60 + 120 + 180

    // Clean up
    for (const recordingId of recordingIds) {
      await fileManager.deleteRecording(recordingId);
    }

    const finalRecordings = await fileManager.getRecordings();
    expect(finalRecordings).toHaveLength(0);
  });
});