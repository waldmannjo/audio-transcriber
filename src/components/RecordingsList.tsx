import React, { useState, useRef, useEffect } from 'react';
import { RecordingEntry, TranscriptData, ExportFormat, TranscriptionStatus } from '../types/interfaces';

interface RecordingsListProps {
  recordings: RecordingEntry[];
  transcripts: { [recordingId: string]: TranscriptData };
  transcriptionProgress: { [recordingId: string]: number };
  onDeleteRecording: (id: string) => void;
  onExportTranscript: (id: string, format: ExportFormat) => void;
  onTranscribeRecording: (id: string, language: 'en' | 'de') => void;
}

interface PlaybackState {
  recordingId: string | null;
  isPlaying: boolean;
  currentTime: number;
  duration: number;
}

const RecordingsList: React.FC<RecordingsListProps> = ({
  recordings,
  transcripts,
  transcriptionProgress,
  onDeleteRecording,
  onExportTranscript,
  onTranscribeRecording
}) => {
  const [playbackState, setPlaybackState] = useState<PlaybackState>({
    recordingId: null,
    isPlaying: false,
    currentTime: 0,
    duration: 0
  });
  const [expandedRecording, setExpandedRecording] = useState<string | null>(null);
  const [editingTranscript, setEditingTranscript] = useState<string | null>(null);
  const [editedText, setEditedText] = useState<string>('');
  const [searchTerm, setSearchTerm] = useState<string>('');
  
  const audioRef = useRef<HTMLAudioElement>(null);

  // Update playback state when audio element changes
  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;

    const updateTime = () => {
      setPlaybackState(prev => ({
        ...prev,
        currentTime: audio.currentTime,
        duration: audio.duration || 0
      }));
    };

    const handleEnded = () => {
      setPlaybackState(prev => ({
        ...prev,
        isPlaying: false,
        currentTime: 0
      }));
    };

    const handleLoadedMetadata = () => {
      setPlaybackState(prev => ({
        ...prev,
        duration: audio.duration || 0
      }));
    };

    audio.addEventListener('timeupdate', updateTime);
    audio.addEventListener('ended', handleEnded);
    audio.addEventListener('loadedmetadata', handleLoadedMetadata);

    return () => {
      audio.removeEventListener('timeupdate', updateTime);
      audio.removeEventListener('ended', handleEnded);
      audio.removeEventListener('loadedmetadata', handleLoadedMetadata);
    };
  }, [playbackState.recordingId]);

  const formatDuration = (seconds: number): string => {
    if (!seconds || isNaN(seconds)) return '00:00';
    const minutes = Math.floor(seconds / 60);
    const remainingSeconds = Math.floor(seconds % 60);
    return `${minutes.toString().padStart(2, '0')}:${remainingSeconds.toString().padStart(2, '0')}`;
  };

  const formatDate = (date: Date): string => {
    return new Intl.DateTimeFormat('en-US', {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit'
    }).format(date);
  };

  const handlePlayPause = (recording: RecordingEntry) => {
    const audio = audioRef.current;
    if (!audio) return;

    if (playbackState.recordingId === recording.id && playbackState.isPlaying) {
      // Pause current recording
      audio.pause();
      setPlaybackState(prev => ({ ...prev, isPlaying: false }));
    } else {
      // Play new recording or resume current
      if (playbackState.recordingId !== recording.id) {
        // Check if this is a mock recording (fake file path)
        if (recording.audioFilePath.startsWith('/recordings/recording_')) {
          console.warn('Cannot play mock recording - no actual audio file exists');
          alert('Playback not available for mock recordings. This would work with real recorded audio files.');
          return;
        }
        
        audio.src = recording.audioFilePath;
        setPlaybackState({
          recordingId: recording.id,
          isPlaying: true,
          currentTime: 0,
          duration: 0
        });
      } else {
        setPlaybackState(prev => ({ ...prev, isPlaying: true }));
      }
      audio.play()?.catch?.(console.error);
    }
  };

  const handleSeek = (recording: RecordingEntry, percentage: number) => {
    const audio = audioRef.current;
    if (!audio || playbackState.recordingId !== recording.id) return;

    const newTime = (percentage / 100) * audio.duration;
    audio.currentTime = newTime;
    setPlaybackState(prev => ({ ...prev, currentTime: newTime }));
  };

  const handleTranscriptEdit = (recordingId: string) => {
    const transcript = transcripts[recordingId];
    if (transcript) {
      setEditingTranscript(recordingId);
      setEditedText(transcript.fullText);
    }
  };

  const handleSaveTranscript = (recordingId: string) => {
    // In a real implementation, this would save to the backend
    console.log('Saving transcript for recording:', recordingId, editedText);
    setEditingTranscript(null);
    setEditedText('');
  };

  const handleCancelEdit = () => {
    setEditingTranscript(null);
    setEditedText('');
  };

  const getTranscriptionStatus = (recording: RecordingEntry): TranscriptionStatus => {
    if (transcripts[recording.id]) {
      return TranscriptionStatus.COMPLETED;
    }
    if (transcriptionProgress[recording.id] !== undefined) {
      return TranscriptionStatus.PROCESSING;
    }
    return TranscriptionStatus.PENDING;
  };

  const filteredRecordings = recordings.filter(recording => {
    if (!searchTerm) return true;
    const searchLower = searchTerm.toLowerCase();
    return (
      recording.title?.toLowerCase().includes(searchLower) ||
      formatDate(recording.timestamp).toLowerCase().includes(searchLower) ||
      transcripts[recording.id]?.fullText.toLowerCase().includes(searchLower)
    );
  });

  if (recordings.length === 0) {
    return (
      <div className="recordings-list empty">
        <div className="empty-state">
          <h3>No Recordings Yet</h3>
          <p>Start recording to see your audio files here.</p>
        </div>
      </div>
    );
  }

  return (
    <div className="recordings-list">
      <div className="list-header">
        <h2>Recordings ({recordings.length})</h2>
        <div className="search-bar">
          <input
            type="text"
            placeholder="Search recordings..."
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            className="search-input"
          />
        </div>
      </div>

      <audio ref={audioRef} preload="metadata" />

      <div className="recordings-container">
        {filteredRecordings.map((recording) => {
          const transcript = transcripts[recording.id];
          const progress = transcriptionProgress[recording.id];
          const status = getTranscriptionStatus(recording);
          const isExpanded = expandedRecording === recording.id;
          const isCurrentlyPlaying = playbackState.recordingId === recording.id && playbackState.isPlaying;
          const isCurrentRecording = playbackState.recordingId === recording.id;

          return (
            <div key={recording.id} className={`recording-item ${isExpanded ? 'expanded' : ''}`}>
              <div className="recording-header" onClick={() => setExpandedRecording(isExpanded ? null : recording.id)}>
                <div className="recording-info">
                  <h3 className="recording-title">
                    {recording.title || `Recording ${recording.id.slice(0, 8)}`}
                  </h3>
                  <div className="recording-metadata">
                    <span className="recording-date">{formatDate(recording.timestamp)}</span>
                    <span className="recording-duration">{formatDuration(recording.duration)}</span>
                    <span className={`transcription-status status-${status.toLowerCase()}`}>
                      {status === TranscriptionStatus.PROCESSING && progress !== undefined
                        ? `Transcribing... ${Math.round(progress)}%`
                        : status.charAt(0).toUpperCase() + status.slice(1)
                      }
                    </span>
                  </div>
                </div>
                <div className="expand-icon">
                  <span className={`chevron ${isExpanded ? 'expanded' : ''}`}>▼</span>
                </div>
              </div>

              {isExpanded && (
                <div className="recording-details">
                  {/* Audio Playback Controls */}
                  <div className="playback-controls">
                    <button
                      className={`play-button ${isCurrentlyPlaying ? 'playing' : ''}`}
                      onClick={() => handlePlayPause(recording)}
                    >
                      {isCurrentlyPlaying ? '⏸️' : '▶️'}
                    </button>
                    
                    <div className="progress-container">
                      <div 
                        className="progress-bar"
                        onClick={(e) => {
                          const rect = e.currentTarget.getBoundingClientRect();
                          const percentage = ((e.clientX - rect.left) / rect.width) * 100;
                          handleSeek(recording, percentage);
                        }}
                      >
                        <div 
                          className="progress-fill"
                          style={{
                            width: isCurrentRecording && playbackState.duration > 0
                              ? `${(playbackState.currentTime / playbackState.duration) * 100}%`
                              : '0%'
                          }}
                        />
                      </div>
                      <div className="time-display">
                        <span>{formatDuration(isCurrentRecording ? playbackState.currentTime : 0)}</span>
                        <span>/</span>
                        <span>{formatDuration(recording.duration)}</span>
                      </div>
                    </div>
                  </div>

                  {/* Transcription Section */}
                  <div className="transcription-section">
                    {status === TranscriptionStatus.PENDING && (
                      <div className="transcription-actions">
                        <p>No transcript available</p>
                        <div className="transcribe-buttons">
                          <button
                            className="transcribe-btn"
                            onClick={() => onTranscribeRecording(recording.id, 'en')}
                          >
                            Transcribe (English)
                          </button>
                          <button
                            className="transcribe-btn"
                            onClick={() => onTranscribeRecording(recording.id, 'de')}
                          >
                            Transcribe (German)
                          </button>
                        </div>
                      </div>
                    )}

                    {status === TranscriptionStatus.PROCESSING && (
                      <div className="transcription-progress">
                        <p>Transcribing audio...</p>
                        <div className="progress-bar">
                          <div 
                            className="progress-fill"
                            style={{ width: `${progress || 0}%` }}
                          />
                        </div>
                        <span>{Math.round(progress || 0)}%</span>
                      </div>
                    )}

                    {status === TranscriptionStatus.COMPLETED && transcript && (
                      <div className="transcript-content">
                        <div className="transcript-header">
                          <h4>Transcript ({transcript.language.toUpperCase()})</h4>
                          <div className="transcript-actions">
                            <button
                              className="edit-btn"
                              onClick={() => handleTranscriptEdit(recording.id)}
                            >
                              Edit
                            </button>
                            <button
                              className="export-btn"
                              onClick={() => onExportTranscript(recording.id, ExportFormat.TXT)}
                            >
                              Export TXT
                            </button>
                            <button
                              className="export-btn"
                              onClick={() => onExportTranscript(recording.id, ExportFormat.JSON)}
                            >
                              Export JSON
                            </button>
                          </div>
                        </div>

                        {editingTranscript === recording.id ? (
                          <div className="transcript-editor">
                            <textarea
                              value={editedText}
                              onChange={(e) => setEditedText(e.target.value)}
                              className="transcript-textarea"
                              rows={10}
                            />
                            <div className="editor-actions">
                              <button
                                className="save-btn"
                                onClick={() => handleSaveTranscript(recording.id)}
                              >
                                Save
                              </button>
                              <button
                                className="cancel-btn"
                                onClick={handleCancelEdit}
                              >
                                Cancel
                              </button>
                            </div>
                          </div>
                        ) : (
                          <div className="transcript-text">
                            <p>{transcript.fullText}</p>
                            <div className="transcript-meta">
                              <span>Confidence: {Math.round(transcript.confidence * 100)}%</span>
                              <span>Model: {transcript.model}</span>
                              <span>Processing time: {transcript.processingTime}s</span>
                            </div>
                          </div>
                        )}
                      </div>
                    )}
                  </div>

                  {/* Recording Actions */}
                  <div className="recording-actions">
                    <button
                      className="delete-btn"
                      onClick={() => {
                        if (window.confirm('Are you sure you want to delete this recording?')) {
                          onDeleteRecording(recording.id);
                        }
                      }}
                    >
                      Delete Recording
                    </button>
                  </div>
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
};

export default RecordingsList;