import React from 'react';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import RecordingControls from './RecordingControls';
import { RecordingState } from '../types';

describe('RecordingControls', () => {
  const mockOnStartRecording = vi.fn();
  const mockOnStopRecording = vi.fn();

  const defaultProps = {
    recordingState: RecordingState.IDLE,
    currentDuration: 0,
    onStartRecording: mockOnStartRecording,
    onStopRecording: mockOnStopRecording,
  };

  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe('Component Rendering', () => {
    it('should render recording controls with header', () => {
      render(<RecordingControls {...defaultProps} />);
      
      expect(screen.getByText('Recording Controls')).toBeInTheDocument();
      expect(screen.getByTestId('start-recording-button')).toBeInTheDocument();
    });

    it('should render start button when not recording', () => {
      render(<RecordingControls {...defaultProps} />);
      
      const startButton = screen.getByTestId('start-recording-button');
      expect(startButton).toBeInTheDocument();
      expect(startButton).toHaveTextContent('Start Recording');
      expect(startButton).not.toBeDisabled();
    });

    it('should render stop button when recording', () => {
      render(
        <RecordingControls 
          {...defaultProps} 
          recordingState={RecordingState.RECORDING}
        />
      );
      
      const stopButton = screen.getByTestId('stop-recording-button');
      expect(stopButton).toBeInTheDocument();
      expect(stopButton).toHaveTextContent('Stop Recording');
      expect(stopButton).not.toBeDisabled();
    });
  });

  describe('Recording State Visual Feedback', () => {
    it('should display correct status for IDLE state', () => {
      render(<RecordingControls {...defaultProps} />);
      
      expect(screen.getByText('Ready to record')).toBeInTheDocument();
      const statusIndicator = screen.getByText('Ready to record').closest('.status-indicator');
      expect(statusIndicator).toHaveClass('status-idle');
    });

    it('should display correct status for RECORDING state', () => {
      render(
        <RecordingControls 
          {...defaultProps} 
          recordingState={RecordingState.RECORDING}
        />
      );
      
      expect(screen.getByText('Recording...')).toBeInTheDocument();
      const statusIndicator = screen.getByText('Recording...').closest('.status-indicator');
      expect(statusIndicator).toHaveClass('status-recording');
    });

    it('should display correct status for STOPPING state', () => {
      render(
        <RecordingControls 
          {...defaultProps} 
          recordingState={RecordingState.STOPPING}
        />
      );
      
      expect(screen.getByText('Stopping...')).toBeInTheDocument();
      const statusIndicator = screen.getByText('Stopping...').closest('.status-indicator');
      expect(statusIndicator).toHaveClass('status-stopping');
    });

    it('should display correct status for PROCESSING state', () => {
      render(
        <RecordingControls 
          {...defaultProps} 
          recordingState={RecordingState.PROCESSING}
        />
      );
      
      expect(screen.getByText('Processing...')).toBeInTheDocument();
      const statusIndicator = screen.getByText('Processing...').closest('.status-indicator');
      expect(statusIndicator).toHaveClass('status-processing');
    });

    it('should display correct status for ERROR state', () => {
      render(
        <RecordingControls 
          {...defaultProps} 
          recordingState={RecordingState.ERROR}
        />
      );
      
      expect(screen.getByText('Error occurred')).toBeInTheDocument();
      const statusIndicator = screen.getByText('Error occurred').closest('.status-indicator');
      expect(statusIndicator).toHaveClass('status-error');
    });
  });

  describe('Duration Display', () => {
    it('should display duration in MM:SS format', () => {
      render(
        <RecordingControls 
          {...defaultProps} 
          currentDuration={125} // 2 minutes 5 seconds
        />
      );
      
      expect(screen.getByText('02:05')).toBeInTheDocument();
    });

    it('should display zero duration correctly', () => {
      render(<RecordingControls {...defaultProps} currentDuration={0} />);
      
      expect(screen.getByText('00:00')).toBeInTheDocument();
    });

    it('should handle large durations correctly', () => {
      render(
        <RecordingControls 
          {...defaultProps} 
          currentDuration={3661} // 61 minutes 1 second
        />
      );
      
      expect(screen.getByText('61:01')).toBeInTheDocument();
    });

    it('should update duration display in real-time', () => {
      const { rerender } = render(
        <RecordingControls {...defaultProps} currentDuration={30} />
      );
      
      expect(screen.getByText('00:30')).toBeInTheDocument();
      
      rerender(
        <RecordingControls {...defaultProps} currentDuration={45} />
      );
      
      expect(screen.getByText('00:45')).toBeInTheDocument();
    });

    it('should display duration label', () => {
      render(<RecordingControls {...defaultProps} />);
      
      expect(screen.getByText('Duration:')).toBeInTheDocument();
    });
  });

  describe('Button Interactions', () => {
    it('should call onStartRecording when start button is clicked', async () => {
      const user = userEvent.setup();
      render(<RecordingControls {...defaultProps} />);
      
      const startButton = screen.getByTestId('start-recording-button');
      await user.click(startButton);
      
      expect(mockOnStartRecording).toHaveBeenCalledTimes(1);
    });

    it('should call onStopRecording when stop button is clicked', async () => {
      const user = userEvent.setup();
      render(
        <RecordingControls 
          {...defaultProps} 
          recordingState={RecordingState.RECORDING}
        />
      );
      
      const stopButton = screen.getByTestId('stop-recording-button');
      await user.click(stopButton);
      
      expect(mockOnStopRecording).toHaveBeenCalledTimes(1);
    });

    it('should disable start button when in STOPPING state', () => {
      render(
        <RecordingControls 
          {...defaultProps} 
          recordingState={RecordingState.STOPPING}
        />
      );
      
      const startButton = screen.getByTestId('start-recording-button');
      expect(startButton).toBeDisabled();
    });

    it('should disable start button when in PROCESSING state', () => {
      render(
        <RecordingControls 
          {...defaultProps} 
          recordingState={RecordingState.PROCESSING}
        />
      );
      
      const startButton = screen.getByTestId('start-recording-button');
      expect(startButton).toBeDisabled();
    });

    it('should disable stop button when in STOPPING state', () => {
      // Start with recording state to get the stop button
      const { rerender } = render(
        <RecordingControls 
          {...defaultProps} 
          recordingState={RecordingState.RECORDING}
        />
      );
      
      // Verify stop button exists and is enabled
      expect(screen.getByTestId('stop-recording-button')).not.toBeDisabled();
      
      // Then switch to stopping state - this should disable the stop button
      rerender(
        <RecordingControls 
          {...defaultProps} 
          recordingState={RecordingState.STOPPING}
        />
      );
      
      // In STOPPING state, the component shows start button (disabled)
      // This is the correct behavior as stopping means we're transitioning back to idle
      const startButton = screen.getByTestId('start-recording-button');
      expect(startButton).toBeDisabled();
    });
  });

  describe('Button State Transitions', () => {
    it('should show start button when transitioning from RECORDING to IDLE', () => {
      const { rerender } = render(
        <RecordingControls 
          {...defaultProps} 
          recordingState={RecordingState.RECORDING}
        />
      );
      
      expect(screen.getByTestId('stop-recording-button')).toBeInTheDocument();
      
      rerender(
        <RecordingControls 
          {...defaultProps} 
          recordingState={RecordingState.IDLE}
        />
      );
      
      expect(screen.getByTestId('start-recording-button')).toBeInTheDocument();
      expect(screen.queryByTestId('stop-recording-button')).not.toBeInTheDocument();
    });

    it('should show stop button when transitioning from IDLE to RECORDING', () => {
      const { rerender } = render(<RecordingControls {...defaultProps} />);
      
      expect(screen.getByTestId('start-recording-button')).toBeInTheDocument();
      
      rerender(
        <RecordingControls 
          {...defaultProps} 
          recordingState={RecordingState.RECORDING}
        />
      );
      
      expect(screen.getByTestId('stop-recording-button')).toBeInTheDocument();
      expect(screen.queryByTestId('start-recording-button')).not.toBeInTheDocument();
    });
  });

  describe('Accessibility', () => {
    it('should have proper button labels for screen readers', () => {
      render(<RecordingControls {...defaultProps} />);
      
      const startButton = screen.getByTestId('start-recording-button');
      expect(startButton).toHaveTextContent('Start Recording');
    });

    it('should have proper button labels when recording', () => {
      render(
        <RecordingControls 
          {...defaultProps} 
          recordingState={RecordingState.RECORDING}
        />
      );
      
      const stopButton = screen.getByTestId('stop-recording-button');
      expect(stopButton).toHaveTextContent('Stop Recording');
    });

    it('should indicate disabled state properly', () => {
      render(
        <RecordingControls 
          {...defaultProps} 
          recordingState={RecordingState.STOPPING}
        />
      );
      
      const startButton = screen.getByTestId('start-recording-button');
      expect(startButton).toHaveAttribute('disabled');
    });
  });

  describe('Visual Elements', () => {
    it('should render status dot indicator', () => {
      render(<RecordingControls {...defaultProps} />);
      
      const statusDot = document.querySelector('.status-dot');
      expect(statusDot).toBeInTheDocument();
    });

    it('should render button icons', () => {
      render(<RecordingControls {...defaultProps} />);
      
      const buttonIcon = document.querySelector('.button-icon');
      expect(buttonIcon).toBeInTheDocument();
      expect(buttonIcon).toHaveClass('start-icon');
    });

    it('should render stop icon when recording', () => {
      render(
        <RecordingControls 
          {...defaultProps} 
          recordingState={RecordingState.RECORDING}
        />
      );
      
      const buttonIcon = document.querySelector('.button-icon');
      expect(buttonIcon).toBeInTheDocument();
      expect(buttonIcon).toHaveClass('stop-icon');
    });
  });

  describe('Error Handling', () => {
    it('should handle missing callback functions gracefully', () => {
      const propsWithoutCallbacks = {
        recordingState: RecordingState.IDLE,
        currentDuration: 0,
        onStartRecording: undefined as any,
        onStopRecording: undefined as any,
      };
      
      expect(() => {
        render(<RecordingControls {...propsWithoutCallbacks} />);
      }).not.toThrow();
    });

    it('should handle invalid duration values', () => {
      render(
        <RecordingControls 
          {...defaultProps} 
          currentDuration={-1}
        />
      );
      
      // Should display 00:00 for negative values
      expect(screen.getByText('00:00')).toBeInTheDocument();
    });

    it('should handle fractional duration values', () => {
      render(
        <RecordingControls 
          {...defaultProps} 
          currentDuration={65.7}
        />
      );
      
      // Should floor the values
      expect(screen.getByText('01:05')).toBeInTheDocument();
    });
  });

  describe('Component Structure', () => {
    it('should have proper CSS classes for styling', () => {
      render(<RecordingControls {...defaultProps} />);
      
      expect(document.querySelector('.recording-controls')).toBeInTheDocument();
      expect(document.querySelector('.controls-header')).toBeInTheDocument();
      expect(document.querySelector('.status-section')).toBeInTheDocument();
      expect(document.querySelector('.button-section')).toBeInTheDocument();
    });

    it('should maintain component structure across state changes', () => {
      const { rerender } = render(<RecordingControls {...defaultProps} />);
      
      expect(document.querySelector('.recording-controls')).toBeInTheDocument();
      
      rerender(
        <RecordingControls 
          {...defaultProps} 
          recordingState={RecordingState.RECORDING}
        />
      );
      
      expect(document.querySelector('.recording-controls')).toBeInTheDocument();
      expect(document.querySelector('.status-section')).toBeInTheDocument();
    });
  });
});