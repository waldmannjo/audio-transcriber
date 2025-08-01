import React, { useState, useEffect } from 'react';
import { RecordingState } from '../types/interfaces';

interface RecordingControlsProps {
  recordingState: RecordingState;
  currentDuration: number;
  onStartRecording: () => void;
  onStopRecording: () => void;
}

const RecordingControls: React.FC<RecordingControlsProps> = ({
  recordingState,
  currentDuration,
  onStartRecording,
  onStopRecording
}) => {
  const [displayDuration, setDisplayDuration] = useState(0);

  // Update display duration with real-time updates
  useEffect(() => {
    setDisplayDuration(currentDuration);
  }, [currentDuration]);

  // Format duration as MM:SS
  const formatDuration = (seconds: number): string => {
    // Handle negative values by treating them as 0
    const safeSeconds = Math.max(0, seconds);
    const minutes = Math.floor(safeSeconds / 60);
    const remainingSeconds = Math.floor(safeSeconds % 60);
    return `${minutes.toString().padStart(2, '0')}:${remainingSeconds.toString().padStart(2, '0')}`;
  };

  // Get status text based on recording state
  const getStatusText = (): string => {
    switch (recordingState) {
      case RecordingState.IDLE:
        return 'Ready to record';
      case RecordingState.RECORDING:
        return 'Recording...';
      case RecordingState.STOPPING:
        return 'Stopping...';
      case RecordingState.PROCESSING:
        return 'Processing...';
      case RecordingState.ERROR:
        return 'Error occurred';
      default:
        return 'Unknown state';
    }
  };

  // Get CSS class for status indicator
  const getStatusClass = (): string => {
    switch (recordingState) {
      case RecordingState.IDLE:
        return 'status-idle';
      case RecordingState.RECORDING:
        return 'status-recording';
      case RecordingState.STOPPING:
        return 'status-stopping';
      case RecordingState.PROCESSING:
        return 'status-processing';
      case RecordingState.ERROR:
        return 'status-error';
      default:
        return 'status-unknown';
    }
  };

  const isRecording = recordingState === RecordingState.RECORDING;
  const isDisabled = recordingState === RecordingState.STOPPING || recordingState === RecordingState.PROCESSING;

  return (
    <div className="recording-controls">
      <div className="controls-header">
        <h2>Recording Controls</h2>
      </div>
      
      <div className="status-section">
        <div className={`status-indicator ${getStatusClass()}`}>
          <div className="status-dot"></div>
          <span className="status-text">{getStatusText()}</span>
        </div>
        
        <div className="duration-display">
          <span className="duration-label">Duration:</span>
          <span className="duration-time">{formatDuration(displayDuration)}</span>
        </div>
      </div>

      <div className="button-section">
        {!isRecording ? (
          <button
            className="record-button start-button"
            onClick={onStartRecording}
            disabled={isDisabled}
            data-testid="start-recording-button"
          >
            <div className="button-icon start-icon"></div>
            <span>Start Recording</span>
          </button>
        ) : (
          <button
            className="record-button stop-button"
            onClick={onStopRecording}
            disabled={isDisabled}
            data-testid="stop-recording-button"
          >
            <div className="button-icon stop-icon"></div>
            <span>Stop Recording</span>
          </button>
        )}
      </div>
    </div>
  );
};

export default RecordingControls;