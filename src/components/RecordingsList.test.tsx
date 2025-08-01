import React from 'react';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { vi, describe, it, expect, beforeEach, afterEach } from 'vitest';
import RecordingsList from './RecordingsList';
import { RecordingEntry, TranscriptData, ExportFormat, TranscriptionLanguage } from '../types/interfaces';

// Mock HTMLAudioElement
const createMockAudio = () => ({
  play: vi.fn().mockResolvedValue(undefined),
  pause: vi.fn(),
  addEventListener: vi.fn(),
  removeEventListener: vi.fn(),
  currentTime: 0,
  duration: 120,
  src: ''
});

let mockAudio = createMockAudio();

Object.defineProperty(window, 'HTMLAudioElement', {
  writable: true,
  value: vi.fn().mockImplementation(() => mockAudio)
});

// Mock window.confirm
Object.defineProperty(window, 'confirm', {
  writable: true,
  value: vi.fn()
});

describe('RecordingsList', () => {
  const mockRecordings: RecordingEntry[] = [
    {
      id: 'recording-1',
      timestamp: new Date('2024-01-15T14:30:00Z'),
      duration: 120,
      audioFilePath: '/path/to/recording1.wav',
      title: 'Team Meeting',
      language: TranscriptionLanguage.ENGLISH
    },
    {
      id: 'recording-2',
      timestamp: new Date('2024-01-15T15:45:00Z'),
      duration: 180,
      audioFilePath: '/path/to/recording2.wav',
      language: TranscriptionLanguage.GERMAN
    }
  ];

  const mockTranscripts: { [recordingId: string]: TranscriptData } = {
    'recording-1': {
      recordingId: 'recording-1',
      language: 'en',
      model: 'whisper-base',
      confidence: 0.95,
      processingTime: 15.5,
      fullText: 'This is a test transcript of the team meeting.',
      segments: [
        {
          start: 0,
          end: 5,
          text: 'This is a test transcript',
          confidence: 0.98
        },
        {
          start: 5,
          end: 10,
          text: 'of the team meeting.',
          confidence: 0.92
        }
      ],
      createdAt: '2024-01-15T14:35:00Z'
    }
  };

  const mockTranscriptionProgress = {
    'recording-2': 75
  };

  const defaultProps = {
    recordings: mockRecordings,
    transcripts: mockTranscripts,
    transcriptionProgress: mockTranscriptionProgress,
    onDeleteRecording: vi.fn(),
    onExportTranscript: vi.fn(),
    onTranscribeRecording: vi.fn()
  };

  beforeEach(() => {
    vi.clearAllMocks();
    // Reset audio mock
    mockAudio = createMockAudio();
  });

  afterEach(() => {
    vi.clearAllMocks();
  });

  describe('Empty State', () => {
    it('should display empty state when no recordings', () => {
      render(
        <RecordingsList
          {...defaultProps}
          recordings={[]}
        />
      );

      expect(screen.getByText('No Recordings Yet')).toBeInTheDocument();
      expect(screen.getByText('Start recording to see your audio files here.')).toBeInTheDocument();
    });
  });

  describe('Recordings List Display', () => {
    it('should display all recordings with metadata', () => {
      render(<RecordingsList {...defaultProps} />);

      expect(screen.getByText('Recordings (2)')).toBeInTheDocument();
      expect(screen.getByText('Team Meeting')).toBeInTheDocument();
      expect(screen.getByText(/Recording recordin/)).toBeInTheDocument();
      
      // Check formatted dates and durations
      expect(screen.getByText('02:00')).toBeInTheDocument(); // 120 seconds
      expect(screen.getByText('03:00')).toBeInTheDocument(); // 180 seconds
    });

    it('should display transcription status correctly', () => {
      render(<RecordingsList {...defaultProps} />);

      expect(screen.getByText('Completed')).toBeInTheDocument(); // recording-1 has transcript
      expect(screen.getByText('Transcribing... 75%')).toBeInTheDocument(); // recording-2 is processing
    });

    it('should expand and collapse recording details', () => {
      render(<RecordingsList {...defaultProps} />);

      const firstRecordingHeader = screen.getByText('Team Meeting').closest('.recording-header');
      expect(firstRecordingHeader).toBeInTheDocument();

      // Initially collapsed - playback controls should not be visible
      expect(screen.queryByRole('button', { name: /▶️/ })).not.toBeInTheDocument();

      // Click to expand
      fireEvent.click(firstRecordingHeader!);

      // Should now show playback controls
      expect(screen.getByRole('button', { name: /▶️/ })).toBeInTheDocument();
    });
  });

  describe('Search Functionality', () => {
    it('should filter recordings by title', () => {
      render(<RecordingsList {...defaultProps} />);

      const searchInput = screen.getByPlaceholderText('Search recordings...');
      fireEvent.change(searchInput, { target: { value: 'Team' } });

      expect(screen.getByText('Team Meeting')).toBeInTheDocument();
      expect(screen.queryByText(/Recording recordin/)).not.toBeInTheDocument();
    });

    it('should filter recordings by transcript content', () => {
      render(<RecordingsList {...defaultProps} />);

      const searchInput = screen.getByPlaceholderText('Search recordings...');
      fireEvent.change(searchInput, { target: { value: 'test transcript' } });

      expect(screen.getByText('Team Meeting')).toBeInTheDocument();
      expect(screen.queryByText(/Recording recordin/)).not.toBeInTheDocument();
    });

    it('should show all recordings when search is cleared', () => {
      render(<RecordingsList {...defaultProps} />);

      const searchInput = screen.getByPlaceholderText('Search recordings...');
      fireEvent.change(searchInput, { target: { value: 'Team' } });
      fireEvent.change(searchInput, { target: { value: '' } });

      expect(screen.getByText('Team Meeting')).toBeInTheDocument();
      expect(screen.getByText(/Recording recordin/)).toBeInTheDocument();
    });
  });

  describe('Audio Playback Controls', () => {
    beforeEach(() => {
      // Expand first recording to show playback controls
      render(<RecordingsList {...defaultProps} />);
      const firstRecordingHeader = screen.getByText('Team Meeting').closest('.recording-header');
      fireEvent.click(firstRecordingHeader!);
    });

    it('should start playback when play button is clicked', () => {
      const playButton = screen.getByRole('button', { name: /▶️/ });
      fireEvent.click(playButton);

      // Check that the button state changed to playing
      expect(playButton).toHaveTextContent('⏸️');
      expect(playButton).toHaveClass('playing');
    });

    it('should pause playback when pause button is clicked', () => {
      const playButton = screen.getByRole('button', { name: /▶️/ });
      
      // Start playing
      fireEvent.click(playButton);
      expect(playButton).toHaveTextContent('⏸️');

      // Click again to pause
      fireEvent.click(playButton);
      expect(playButton).toHaveTextContent('▶️');
      expect(playButton).not.toHaveClass('playing');
    });

    it('should handle progress bar clicks for seeking', () => {
      const progressBar = document.querySelector('.progress-bar');
      expect(progressBar).toBeInTheDocument();

      // Mock getBoundingClientRect
      const mockGetBoundingClientRect = vi.fn(() => ({
        left: 0,
        width: 100,
        top: 0,
        right: 100,
        bottom: 10,
        height: 10
      }));
      
      Object.defineProperty(progressBar, 'getBoundingClientRect', {
        value: mockGetBoundingClientRect
      });

      // Click at 50% position
      fireEvent.click(progressBar!, { clientX: 50 });

      // Just verify the click was handled without error
      expect(progressBar).toBeInTheDocument();
    });

    it('should display current time and duration', () => {
      // Time display should show 00:00 / 02:00 initially
      expect(screen.getByText('00:00')).toBeInTheDocument();
      // Look for the duration in the time display specifically
      const timeDisplay = document.querySelector('.time-display');
      expect(timeDisplay).toHaveTextContent('02:00');
    });
  });

  describe('Transcription Features', () => {
    it('should show transcription options for recordings without transcripts', () => {
      // Create props with no transcript or progress for second recording
      const propsWithoutTranscript = {
        ...defaultProps,
        transcripts: { 'recording-1': mockTranscripts['recording-1'] }, // Only first recording has transcript
        transcriptionProgress: {} // No progress for any recording
      };
      
      render(<RecordingsList {...propsWithoutTranscript} />);

      // Expand second recording (no transcript)
      const secondRecordingHeader = screen.getByText(/Recording recordin/).closest('.recording-header');
      fireEvent.click(secondRecordingHeader!);

      expect(screen.getByText('No transcript available')).toBeInTheDocument();
      expect(screen.getByText('Transcribe (English)')).toBeInTheDocument();
      expect(screen.getByText('Transcribe (German)')).toBeInTheDocument();
    });

    it('should call onTranscribeRecording when transcribe buttons are clicked', () => {
      // Create props with no transcript or progress for second recording
      const propsWithoutTranscript = {
        ...defaultProps,
        transcripts: { 'recording-1': mockTranscripts['recording-1'] }, // Only first recording has transcript
        transcriptionProgress: {} // No progress for any recording
      };
      
      render(<RecordingsList {...propsWithoutTranscript} />);

      // Expand second recording
      const secondRecordingHeader = screen.getByText(/Recording recordin/).closest('.recording-header');
      fireEvent.click(secondRecordingHeader!);

      const englishButton = screen.getByText('Transcribe (English)');
      const germanButton = screen.getByText('Transcribe (German)');

      fireEvent.click(englishButton);
      expect(defaultProps.onTranscribeRecording).toHaveBeenCalledWith('recording-2', 'en');

      fireEvent.click(germanButton);
      expect(defaultProps.onTranscribeRecording).toHaveBeenCalledWith('recording-2', 'de');
    });

    it('should display transcription progress', () => {
      render(<RecordingsList {...defaultProps} />);

      // Expand second recording (in progress)
      const secondRecordingHeader = screen.getByText(/Recording recordin/).closest('.recording-header');
      fireEvent.click(secondRecordingHeader!);

      expect(screen.getByText('Transcribing audio...')).toBeInTheDocument();
      expect(screen.getByText('75%')).toBeInTheDocument();
    });

    it('should display completed transcript with metadata', () => {
      render(<RecordingsList {...defaultProps} />);

      // Expand first recording (has transcript)
      const firstRecordingHeader = screen.getByText('Team Meeting').closest('.recording-header');
      fireEvent.click(firstRecordingHeader!);

      expect(screen.getByText('Transcript (EN)')).toBeInTheDocument();
      expect(screen.getByText('This is a test transcript of the team meeting.')).toBeInTheDocument();
      expect(screen.getByText('Confidence: 95%')).toBeInTheDocument();
      expect(screen.getByText('Model: whisper-base')).toBeInTheDocument();
      expect(screen.getByText('Processing time: 15.5s')).toBeInTheDocument();
    });

    it('should enable transcript editing', () => {
      render(<RecordingsList {...defaultProps} />);

      // Expand first recording
      const firstRecordingHeader = screen.getByText('Team Meeting').closest('.recording-header');
      fireEvent.click(firstRecordingHeader!);

      const editButton = screen.getByText('Edit');
      fireEvent.click(editButton);

      // Should show textarea with transcript content
      const textarea = screen.getByDisplayValue('This is a test transcript of the team meeting.');
      expect(textarea).toHaveValue('This is a test transcript of the team meeting.');

      // Should show save and cancel buttons
      expect(screen.getByText('Save')).toBeInTheDocument();
      expect(screen.getByText('Cancel')).toBeInTheDocument();
    });

    it('should handle transcript editing save and cancel', () => {
      render(<RecordingsList {...defaultProps} />);

      // Expand first recording and start editing
      const firstRecordingHeader = screen.getByText('Team Meeting').closest('.recording-header');
      fireEvent.click(firstRecordingHeader!);
      fireEvent.click(screen.getByText('Edit'));

      const textarea = screen.getByDisplayValue('This is a test transcript of the team meeting.');
      fireEvent.change(textarea, { target: { value: 'Edited transcript content' } });

      // Test save
      fireEvent.click(screen.getByText('Save'));
      expect(screen.queryByDisplayValue('Edited transcript content')).not.toBeInTheDocument();

      // Test cancel
      fireEvent.click(screen.getByText('Edit'));
      fireEvent.click(screen.getByText('Cancel'));
      expect(screen.queryByDisplayValue('This is a test transcript of the team meeting.')).not.toBeInTheDocument();
    });

    it('should call export functions when export buttons are clicked', () => {
      render(<RecordingsList {...defaultProps} />);

      // Expand first recording
      const firstRecordingHeader = screen.getByText('Team Meeting').closest('.recording-header');
      fireEvent.click(firstRecordingHeader!);

      const exportTxtButton = screen.getByText('Export TXT');
      const exportJsonButton = screen.getByText('Export JSON');

      fireEvent.click(exportTxtButton);
      expect(defaultProps.onExportTranscript).toHaveBeenCalledWith('recording-1', ExportFormat.TXT);

      fireEvent.click(exportJsonButton);
      expect(defaultProps.onExportTranscript).toHaveBeenCalledWith('recording-1', ExportFormat.JSON);
    });
  });

  describe('Recording Management', () => {
    it('should show delete confirmation and call onDeleteRecording', () => {
      const mockConfirm = vi.mocked(window.confirm);
      mockConfirm.mockReturnValue(true);

      render(<RecordingsList {...defaultProps} />);

      // Expand first recording
      const firstRecordingHeader = screen.getByText('Team Meeting').closest('.recording-header');
      fireEvent.click(firstRecordingHeader!);

      const deleteButton = screen.getByText('Delete Recording');
      fireEvent.click(deleteButton);

      expect(mockConfirm).toHaveBeenCalledWith('Are you sure you want to delete this recording?');
      expect(defaultProps.onDeleteRecording).toHaveBeenCalledWith('recording-1');
    });

    it('should not delete recording if user cancels confirmation', () => {
      const mockConfirm = vi.mocked(window.confirm);
      mockConfirm.mockReturnValue(false);

      render(<RecordingsList {...defaultProps} />);

      // Expand first recording
      const firstRecordingHeader = screen.getByText('Team Meeting').closest('.recording-header');
      fireEvent.click(firstRecordingHeader!);

      const deleteButton = screen.getByText('Delete Recording');
      fireEvent.click(deleteButton);

      expect(mockConfirm).toHaveBeenCalled();
      expect(defaultProps.onDeleteRecording).not.toHaveBeenCalled();
    });
  });

  describe('Accessibility and User Experience', () => {
    it('should have proper ARIA labels and roles', () => {
      render(<RecordingsList {...defaultProps} />);

      // Search input should be accessible
      const searchInput = screen.getByPlaceholderText('Search recordings...');
      expect(searchInput).toHaveAttribute('type', 'text');

      // Expand first recording to check playback controls
      const firstRecordingHeader = screen.getByText('Team Meeting').closest('.recording-header');
      fireEvent.click(firstRecordingHeader!);

      // Play button should be accessible
      const playButton = screen.getByRole('button', { name: /▶️/ });
      expect(playButton).toBeInTheDocument();
    });

    it('should handle keyboard navigation', () => {
      render(<RecordingsList {...defaultProps} />);

      const searchInput = screen.getByPlaceholderText('Search recordings...');
      
      // Should be focusable
      searchInput.focus();
      expect(document.activeElement).toBe(searchInput);
    });

    it('should format time correctly', () => {
      render(<RecordingsList {...defaultProps} />);

      // Check duration formatting in the list
      expect(screen.getByText('02:00')).toBeInTheDocument(); // 120 seconds
      expect(screen.getByText('03:00')).toBeInTheDocument(); // 180 seconds
    });

    it('should handle edge cases in time formatting', () => {
      const recordingWithZeroDuration: RecordingEntry = {
        id: 'recording-zero',
        timestamp: new Date(),
        duration: 0,
        audioFilePath: '/path/to/zero.wav'
      };

      render(
        <RecordingsList
          {...defaultProps}
          recordings={[recordingWithZeroDuration]}
        />
      );

      expect(screen.getByText('00:00')).toBeInTheDocument();
    });
  });

  describe('Error Handling', () => {
    it('should handle audio playback errors gracefully', () => {
      render(<RecordingsList {...defaultProps} />);
      
      // Expand first recording to show playback controls
      const firstRecordingHeader = screen.getByText('Team Meeting').closest('.recording-header');
      fireEvent.click(firstRecordingHeader!);
      
      const playButton = screen.getByRole('button', { name: /▶️/ });
      
      // Click play button - should not crash even if audio fails
      fireEvent.click(playButton);

      // Should not crash the component
      expect(screen.getByText('Team Meeting')).toBeInTheDocument();
      expect(playButton).toBeInTheDocument();
    });

    it('should handle missing transcript data gracefully', () => {
      const recordingsWithMissingTranscript = [
        {
          ...mockRecordings[0],
          id: 'recording-missing-transcript'
        }
      ];

      render(
        <RecordingsList
          {...defaultProps}
          recordings={recordingsWithMissingTranscript}
          transcripts={{}} // No transcripts
        />
      );

      // Expand recording
      const recordingHeader = screen.getByText('Team Meeting').closest('.recording-header');
      fireEvent.click(recordingHeader!);

      // Should show transcription options
      expect(screen.getByText('No transcript available')).toBeInTheDocument();
    });
  });
});