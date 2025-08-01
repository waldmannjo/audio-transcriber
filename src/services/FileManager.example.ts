/**
 * Example usage of FileManager for recording storage and retrieval
 * This file demonstrates the complete workflow of the FileManager service
 */

import { FileManager, RecordingFilter } from './FileManager';
import { 
  TranscriptionResult, 
  TranscriptionLanguage, 
  TranscriptionStatus, 
  ExportFormat 
} from '../types';

async function demonstrateFileManagerUsage() {
  // Initialize FileManager
  const fileManager = new FileManager('./recordings');
  await fileManager.initialize();

  console.log('FileManager initialized successfully');

  try {
    // 1. Save a recording
    console.log('\n1. Saving a recording...');
    const audioData = Buffer.from('This would be actual audio data in a real application');
    const audioFilePath = await fileManager.saveRecording(audioData);
    console.log('Recording saved to:', audioFilePath);

    // Extract recording ID from the file path
    const recordingId = audioFilePath.split('/').slice(-2, -1)[0];
    console.log('Recording ID:', recordingId);

    // 2. Update recording metadata
    console.log('\n2. Updating recording metadata...');
    await fileManager.updateRecordingDuration(recordingId, 125.7);
    await fileManager.updateRecordingTitle(recordingId, 'Team Meeting - Project Planning');
    console.log('Recording metadata updated');

    // 3. Save transcript
    console.log('\n3. Saving transcript...');
    const transcriptData: TranscriptionResult = {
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

    const transcriptPath = await fileManager.saveTranscript(transcriptData, audioFilePath);
    console.log('Transcript saved to:', transcriptPath);

    // 4. Retrieve all recordings
    console.log('\n4. Retrieving all recordings...');
    const allRecordings = await fileManager.getRecordings();
    console.log('Total recordings:', allRecordings.length);
    allRecordings.forEach(recording => {
      console.log(`- ${recording.title} (${recording.duration}s) - ${recording.language || 'No language'}`);
    });

    // 5. Filter recordings
    console.log('\n5. Filtering recordings...');
    
    // Filter by language
    const englishRecordings = await fileManager.getRecordings({ 
      language: TranscriptionLanguage.ENGLISH 
    });
    console.log('English recordings:', englishRecordings.length);

    // Filter by transcript existence
    const recordingsWithTranscripts = await fileManager.getRecordings({ 
      hasTranscript: true 
    });
    console.log('Recordings with transcripts:', recordingsWithTranscripts.length);

    // Search by title
    const meetingRecordings = await fileManager.getRecordings({ 
      searchText: 'meeting' 
    });
    console.log('Recordings containing "meeting":', meetingRecordings.length);

    // Complex filter
    const complexFilter: RecordingFilter = {
      language: TranscriptionLanguage.ENGLISH,
      hasTranscript: true,
      dateFrom: new Date(Date.now() - 24 * 60 * 60 * 1000) // Last 24 hours
    };
    const filteredRecordings = await fileManager.getRecordings(complexFilter);
    console.log('Complex filtered recordings:', filteredRecordings.length);

    // 6. Get recording by ID
    console.log('\n6. Getting recording by ID...');
    const specificRecording = await fileManager.getRecordingById(recordingId);
    if (specificRecording) {
      console.log('Found recording:', specificRecording.title);
    }

    // 7. Get recordings by status
    console.log('\n7. Getting recordings by transcription status...');
    const completedRecordings = await fileManager.getRecordingsByStatus(TranscriptionStatus.COMPLETED);
    console.log('Completed transcriptions:', completedRecordings.length);

    // 8. Export transcript
    console.log('\n8. Exporting transcript...');
    const txtExportPath = await fileManager.exportTranscript(recordingId, ExportFormat.TXT);
    console.log('TXT export saved to:', txtExportPath);

    const jsonExportPath = await fileManager.exportTranscript(recordingId, ExportFormat.JSON);
    console.log('JSON export saved to:', jsonExportPath);

    // 9. Get storage statistics
    console.log('\n9. Getting storage statistics...');
    const stats = await fileManager.getStorageStats();
    console.log('Storage stats:', {
      totalRecordings: stats.totalRecordings,
      totalSize: `${(stats.totalSize / 1024).toFixed(2)} KB`,
      totalDuration: `${stats.totalDuration.toFixed(1)} seconds`
    });

    // 10. Clean up (optional - for demo purposes)
    console.log('\n10. Cleaning up demo recording...');
    await fileManager.deleteRecording(recordingId);
    console.log('Demo recording deleted');

    const finalRecordings = await fileManager.getRecordings();
    console.log('Remaining recordings:', finalRecordings.length);

  } catch (error) {
    console.error('Error during FileManager demonstration:', error);
  }
}

// Advanced usage examples
async function demonstrateAdvancedFeatures() {
  const fileManager = new FileManager('./recordings');
  await fileManager.initialize();

  console.log('\n=== Advanced FileManager Features ===');

  try {
    // Create multiple recordings for demonstration
    const recordings = [
      {
        title: 'English Business Meeting',
        language: TranscriptionLanguage.ENGLISH,
        transcript: 'This is an English business meeting transcript.'
      },
      {
        title: 'German Technical Discussion',
        language: TranscriptionLanguage.GERMAN,
        transcript: 'Dies ist eine deutsche technische Diskussion.'
      },
      {
        title: 'Untranscribed Recording',
        language: undefined,
        transcript: null
      }
    ];

    const recordingIds: string[] = [];

    // Create recordings
    for (let i = 0; i < recordings.length; i++) {
      const recording = recordings[i];
      const audioData = Buffer.from(`Audio data for ${recording.title}`);
      const audioFilePath = await fileManager.saveRecording(audioData);
      const recordingId = audioFilePath.split('/').slice(-2, -1)[0];
      recordingIds.push(recordingId);

      await fileManager.updateRecordingTitle(recordingId, recording.title);
      await fileManager.updateRecordingDuration(recordingId, (i + 1) * 30);

      if (recording.transcript) {
        const transcriptData: TranscriptionResult = {
          text: recording.transcript,
          confidence: 0.9,
          language: recording.language === TranscriptionLanguage.ENGLISH ? 'en' : 'de',
          segments: [{
            start: 0,
            end: 10,
            text: recording.transcript,
            confidence: 0.9
          }]
        };
        await fileManager.saveTranscript(transcriptData, audioFilePath);
      }
    }

    // Demonstrate advanced filtering
    console.log('\n--- Advanced Filtering Examples ---');

    // Date range filtering
    const today = new Date();
    const yesterday = new Date(today.getTime() - 24 * 60 * 60 * 1000);
    const recentRecordings = await fileManager.getRecordings({
      dateFrom: yesterday,
      dateTo: today
    });
    console.log('Recent recordings (last 24h):', recentRecordings.length);

    // Language-specific filtering
    const languageStats = {
      english: await fileManager.getRecordings({ language: TranscriptionLanguage.ENGLISH }),
      german: await fileManager.getRecordings({ language: TranscriptionLanguage.GERMAN }),
      withTranscripts: await fileManager.getRecordings({ hasTranscript: true }),
      withoutTranscripts: await fileManager.getRecordings({ hasTranscript: false })
    };

    console.log('Language distribution:', {
      english: languageStats.english.length,
      german: languageStats.german.length,
      withTranscripts: languageStats.withTranscripts.length,
      withoutTranscripts: languageStats.withoutTranscripts.length
    });

    // Text search examples
    const searchTerms = ['business', 'technical', 'meeting'];
    for (const term of searchTerms) {
      const results = await fileManager.getRecordings({ searchText: term });
      console.log(`Recordings containing "${term}":`, results.length);
    }

    // Status-based retrieval
    const statusCounts = {
      completed: await fileManager.getRecordingsByStatus(TranscriptionStatus.COMPLETED),
      pending: await fileManager.getRecordingsByStatus(TranscriptionStatus.PENDING),
      processing: await fileManager.getRecordingsByStatus(TranscriptionStatus.PROCESSING)
    };

    console.log('Status distribution:', {
      completed: statusCounts.completed.length,
      pending: statusCounts.pending.length,
      processing: statusCounts.processing.length
    });

    // Bulk operations example
    console.log('\n--- Bulk Operations ---');
    const allRecordings = await fileManager.getRecordings();
    console.log('Processing', allRecordings.length, 'recordings...');

    for (const recording of allRecordings) {
      if (recording.transcriptFilePath) {
        // Export all transcripts
        await fileManager.exportTranscript(recording.id, ExportFormat.TXT);
        console.log(`Exported transcript for: ${recording.title}`);
      }
    }

    // Final cleanup
    console.log('\n--- Cleanup ---');
    for (const recordingId of recordingIds) {
      await fileManager.deleteRecording(recordingId);
    }
    console.log('All demo recordings cleaned up');

  } catch (error) {
    console.error('Error in advanced demonstration:', error);
  }
}

// Error handling examples
async function demonstrateErrorHandling() {
  const fileManager = new FileManager('./recordings');
  await fileManager.initialize();

  console.log('\n=== Error Handling Examples ===');

  try {
    // Attempt to get non-existent recording
    const nonExistent = await fileManager.getRecordingById('non-existent-id');
    console.log('Non-existent recording result:', nonExistent); // Should be null

    // Attempt to delete non-existent recording
    try {
      await fileManager.deleteRecording('non-existent-id');
    } catch (error) {
      console.log('Expected error for non-existent recording:', error.message);
    }

    // Attempt to export transcript for non-existent recording
    try {
      await fileManager.exportTranscript('non-existent-id', ExportFormat.TXT);
    } catch (error) {
      console.log('Expected error for non-existent transcript:', error.message);
    }

    console.log('Error handling demonstration completed');

  } catch (error) {
    console.error('Unexpected error in error handling demo:', error);
  }
}

// Run demonstrations if this file is executed directly
if (require.main === module) {
  (async () => {
    await demonstrateFileManagerUsage();
    await demonstrateAdvancedFeatures();
    await demonstrateErrorHandling();
  })().catch(console.error);
}

export {
  demonstrateFileManagerUsage,
  demonstrateAdvancedFeatures,
  demonstrateErrorHandling
};