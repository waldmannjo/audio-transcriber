import React from 'react';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import SettingsPanel, { AudioQuality, SettingsPanelProps } from './SettingsPanel';
import { TranscriptionLanguage } from '../types/interfaces';

// Mock props for testing
const mockProps: SettingsPanelProps = {
  currentLanguage: TranscriptionLanguage.ENGLISH,
  currentAudioQuality: {
    sampleRate: 44100,
    bitDepth: 16,
    channels: 2,
    label: 'High (44.1kHz, 16-bit, Stereo)'
  },
  currentStorageLocation: '/home/user/recordings',
  availableModels: ['whisper-base', 'whisper-small'],
  currentModel: 'whisper-base',
  onLanguageChange: vi.fn(),
  onAudioQualityChange: vi.fn(),
  onStorageLocationChange: vi.fn(),
  onModelChange: vi.fn(),
  onBrowseStorageLocation: vi.fn(),
  onDownloadModel: vi.fn(),
  onDeleteModel: vi.fn()
};

describe('SettingsPanel', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe('Rendering', () => {
    it('renders the settings panel with all sections', () => {
      render(<SettingsPanel {...mockProps} />);
      
      expect(screen.getByText('Settings')).toBeInTheDocument();
      expect(screen.getByText('Configure transcription and recording preferences')).toBeInTheDocument();
      expect(screen.getByText('Transcription Language')).toBeInTheDocument();
      expect(screen.getByText('Audio Quality')).toBeInTheDocument();
      expect(screen.getByText('Storage Location')).toBeInTheDocument();
      expect(screen.getByText('Transcription Models')).toBeInTheDocument();
    });

    it('displays current language selection correctly', () => {
      render(<SettingsPanel {...mockProps} />);
      
      const languageSelect = screen.getByTestId('language-select') as HTMLSelectElement;
      expect(languageSelect.value).toBe(TranscriptionLanguage.ENGLISH);
      // Check the info value shows English
      const languageInfo = screen.getByText('Current Language:').parentElement;
      expect(languageInfo).toHaveTextContent('English');
    });

    it('displays German language when selected', () => {
      const germanProps = {
        ...mockProps,
        currentLanguage: TranscriptionLanguage.GERMAN
      };
      
      render(<SettingsPanel {...germanProps} />);
      
      const languageSelect = screen.getByTestId('language-select') as HTMLSelectElement;
      expect(languageSelect.value).toBe(TranscriptionLanguage.GERMAN);
      // Check the info value shows German
      const languageInfo = screen.getByText('Current Language:').parentElement;
      expect(languageInfo).toHaveTextContent('German');
    });

    it('displays current audio quality settings', () => {
      render(<SettingsPanel {...mockProps} />);
      
      expect(screen.getByText('44100 Hz')).toBeInTheDocument();
      expect(screen.getByText('16 bit')).toBeInTheDocument();
      expect(screen.getByText('Stereo')).toBeInTheDocument();
    });

    it('displays mono for single channel audio', () => {
      const monoProps = {
        ...mockProps,
        currentAudioQuality: {
          sampleRate: 16000,
          bitDepth: 16,
          channels: 1,
          label: 'Low (16kHz, 16-bit, Mono)'
        }
      };
      
      render(<SettingsPanel {...monoProps} />);
      
      expect(screen.getByText('Mono')).toBeInTheDocument();
    });

    it('displays current storage location', () => {
      render(<SettingsPanel {...mockProps} />);
      
      const storageInput = screen.getByTestId('storage-location-input') as HTMLInputElement;
      expect(storageInput.value).toBe('/home/user/recordings');
      expect(storageInput.readOnly).toBe(true);
    });

    it('displays available models with correct status', () => {
      render(<SettingsPanel {...mockProps} />);
      
      expect(screen.getAllByText('Base (74 MB)').length).toBeGreaterThan(0);
      expect(screen.getAllByText('Small (244 MB)').length).toBeGreaterThan(0);
      expect(screen.getByText('Active')).toBeInTheDocument();
      expect(screen.getByText('Installed')).toBeInTheDocument();
    });
  });

  describe('Language Selection', () => {
    it('calls onLanguageChange when language is changed to German', () => {
      render(<SettingsPanel {...mockProps} />);
      
      const languageSelect = screen.getByTestId('language-select');
      fireEvent.change(languageSelect, { target: { value: TranscriptionLanguage.GERMAN } });
      
      expect(mockProps.onLanguageChange).toHaveBeenCalledWith(TranscriptionLanguage.GERMAN);
    });

    it('calls onLanguageChange when language is changed to English', () => {
      const germanProps = {
        ...mockProps,
        currentLanguage: TranscriptionLanguage.GERMAN
      };
      
      render(<SettingsPanel {...germanProps} />);
      
      const languageSelect = screen.getByTestId('language-select');
      fireEvent.change(languageSelect, { target: { value: TranscriptionLanguage.ENGLISH } });
      
      expect(mockProps.onLanguageChange).toHaveBeenCalledWith(TranscriptionLanguage.ENGLISH);
    });

    it('updates language info display when language changes', () => {
      const { rerender } = render(<SettingsPanel {...mockProps} />);
      // Check the info value specifically, not the option text
      expect(screen.getByText('Current Language:')).toBeInTheDocument();
      
      const germanProps = {
        ...mockProps,
        currentLanguage: TranscriptionLanguage.GERMAN
      };
      
      rerender(<SettingsPanel {...germanProps} />);
      // Check that the language info shows German
      const languageInfo = screen.getByText('Current Language:').parentElement;
      expect(languageInfo).toHaveTextContent('German');
    });
  });

  describe('Audio Quality Settings', () => {
    it('calls onAudioQualityChange when quality preset is changed', () => {
      render(<SettingsPanel {...mockProps} />);
      
      const qualitySelect = screen.getByTestId('quality-select');
      fireEvent.change(qualitySelect, { target: { value: '0' } }); // Low quality
      
      expect(mockProps.onAudioQualityChange).toHaveBeenCalledWith({
        sampleRate: 16000,
        bitDepth: 16,
        channels: 1,
        label: 'Low (16kHz, 16-bit, Mono)'
      });
    });

    it('selects correct quality preset based on current settings', () => {
      const lowQualityProps = {
        ...mockProps,
        currentAudioQuality: {
          sampleRate: 16000,
          bitDepth: 16,
          channels: 1,
          label: 'Low (16kHz, 16-bit, Mono)'
        }
      };
      
      render(<SettingsPanel {...lowQualityProps} />);
      
      const qualitySelect = screen.getByTestId('quality-select') as HTMLSelectElement;
      expect(qualitySelect.value).toBe('0');
    });

    it('handles custom audio quality settings not in presets', () => {
      const customQualityProps = {
        ...mockProps,
        currentAudioQuality: {
          sampleRate: 22050,
          bitDepth: 24,
          channels: 1,
          label: 'Custom'
        }
      };
      
      render(<SettingsPanel {...customQualityProps} />);
      
      const qualitySelect = screen.getByTestId('quality-select') as HTMLSelectElement;
      // When no preset matches, it should default to the first option (index 0)
      expect(qualitySelect.value).toBe('0');
    });
  });

  describe('Storage Location', () => {
    it('calls onBrowseStorageLocation when browse button is clicked', async () => {
      mockProps.onBrowseStorageLocation.mockResolvedValue('/new/path');
      
      render(<SettingsPanel {...mockProps} />);
      
      const browseButton = screen.getByTestId('browse-storage-button');
      fireEvent.click(browseButton);
      
      expect(mockProps.onBrowseStorageLocation).toHaveBeenCalled();
    });

    it('calls onStorageLocationChange when new location is selected', async () => {
      const newPath = '/new/storage/path';
      mockProps.onBrowseStorageLocation.mockResolvedValue(newPath);
      
      render(<SettingsPanel {...mockProps} />);
      
      const browseButton = screen.getByTestId('browse-storage-button');
      fireEvent.click(browseButton);
      
      await waitFor(() => {
        expect(mockProps.onStorageLocationChange).toHaveBeenCalledWith(newPath);
      });
    });

    it('does not call onStorageLocationChange when browse is cancelled', async () => {
      mockProps.onBrowseStorageLocation.mockResolvedValue(null);
      
      render(<SettingsPanel {...mockProps} />);
      
      const browseButton = screen.getByTestId('browse-storage-button');
      fireEvent.click(browseButton);
      
      await waitFor(() => {
        expect(mockProps.onStorageLocationChange).not.toHaveBeenCalled();
      });
    });
  });

  describe('Model Management', () => {
    it('calls onModelChange when active model is changed', () => {
      render(<SettingsPanel {...mockProps} />);
      
      const modelSelect = screen.getByTestId('model-select');
      fireEvent.change(modelSelect, { target: { value: 'whisper-small' } });
      
      expect(mockProps.onModelChange).toHaveBeenCalledWith('whisper-small');
    });

    it('shows download button for non-installed models', () => {
      const propsWithMissingModel = {
        ...mockProps,
        availableModels: ['whisper-base'] // whisper-small not installed
      };
      
      render(<SettingsPanel {...propsWithMissingModel} />);
      
      expect(screen.getByTestId('download-whisper-small')).toBeInTheDocument();
      expect(screen.getAllByText('Download').length).toBeGreaterThan(0);
    });

    it('shows delete button for installed non-active models', () => {
      render(<SettingsPanel {...mockProps} />);
      
      expect(screen.getByTestId('delete-whisper-small')).toBeInTheDocument();
      expect(screen.getByText('Delete')).toBeInTheDocument();
    });

    it('does not show delete button for active model', () => {
      render(<SettingsPanel {...mockProps} />);
      
      expect(screen.queryByTestId('delete-whisper-base')).not.toBeInTheDocument();
    });

    it('calls onDownloadModel when download button is clicked', async () => {
      const propsWithMissingModel = {
        ...mockProps,
        availableModels: ['whisper-base']
      };
      
      render(<SettingsPanel {...propsWithMissingModel} />);
      
      const downloadButton = screen.getByTestId('download-whisper-small');
      fireEvent.click(downloadButton);
      
      expect(mockProps.onDownloadModel).toHaveBeenCalledWith('whisper-small');
    });

    it('shows downloading state during model download', async () => {
      const propsWithMissingModel = {
        ...mockProps,
        availableModels: ['whisper-base']
      };
      
      // Mock a slow download
      mockProps.onDownloadModel.mockImplementation(() => 
        new Promise(resolve => setTimeout(resolve, 100))
      );
      
      render(<SettingsPanel {...propsWithMissingModel} />);
      
      const downloadButton = screen.getByTestId('download-whisper-small');
      fireEvent.click(downloadButton);
      
      expect(screen.getByText('Downloading...')).toBeInTheDocument();
      expect(downloadButton).toBeDisabled();
      
      await waitFor(() => {
        expect(screen.queryByText('Downloading...')).not.toBeInTheDocument();
      });
    });

    it('calls onDeleteModel with confirmation when delete button is clicked', async () => {
      // Mock window.confirm
      const originalConfirm = window.confirm;
      window.confirm = vi.fn().mockReturnValue(true);
      
      render(<SettingsPanel {...mockProps} />);
      
      const deleteButton = screen.getByTestId('delete-whisper-small');
      fireEvent.click(deleteButton);
      
      expect(window.confirm).toHaveBeenCalledWith(
        'Are you sure you want to delete the whisper-small model?'
      );
      expect(mockProps.onDeleteModel).toHaveBeenCalledWith('whisper-small');
      
      // Restore original confirm
      window.confirm = originalConfirm;
    });

    it('does not delete model when confirmation is cancelled', async () => {
      // Mock window.confirm to return false
      const originalConfirm = window.confirm;
      window.confirm = vi.fn().mockReturnValue(false);
      
      render(<SettingsPanel {...mockProps} />);
      
      const deleteButton = screen.getByTestId('delete-whisper-small');
      fireEvent.click(deleteButton);
      
      expect(window.confirm).toHaveBeenCalled();
      expect(mockProps.onDeleteModel).not.toHaveBeenCalled();
      
      // Restore original confirm
      window.confirm = originalConfirm;
    });
  });

  describe('Model Status Display', () => {
    it('shows correct status badges for different model states', () => {
      const propsWithVariousModels = {
        ...mockProps,
        availableModels: ['whisper-base', 'whisper-small'],
        currentModel: 'whisper-base'
      };
      
      render(<SettingsPanel {...propsWithVariousModels} />);
      
      // Active model
      expect(screen.getByText('Active')).toBeInTheDocument();
      
      // Installed but not active
      expect(screen.getByText('Installed')).toBeInTheDocument();
      
      // Not installed models should show "Not Installed"
      expect(screen.getAllByText('Not Installed')).toHaveLength(3); // tiny, medium, large
    });

    it('displays model information correctly', () => {
      render(<SettingsPanel {...mockProps} />);
      
      expect(screen.getByText('Tiny (39 MB)')).toBeInTheDocument();
      expect(screen.getByText('Fastest, lowest accuracy')).toBeInTheDocument();
      expect(screen.getAllByText('Base (74 MB)').length).toBeGreaterThan(0);
      expect(screen.getByText('Good balance of speed and accuracy')).toBeInTheDocument();
    });
  });

  describe('Settings Persistence', () => {
    it('maintains settings state across re-renders', () => {
      const { rerender } = render(<SettingsPanel {...mockProps} />);
      
      // Verify initial state
      const languageSelect = screen.getByTestId('language-select') as HTMLSelectElement;
      expect(languageSelect.value).toBe(TranscriptionLanguage.ENGLISH);
      
      // Update props and re-render
      const updatedProps = {
        ...mockProps,
        currentLanguage: TranscriptionLanguage.GERMAN
      };
      
      rerender(<SettingsPanel {...updatedProps} />);
      
      // Verify updated state
      const updatedLanguageSelect = screen.getByTestId('language-select') as HTMLSelectElement;
      expect(updatedLanguageSelect.value).toBe(TranscriptionLanguage.GERMAN);
    });
  });

  describe('Error Handling', () => {
    it('handles download errors gracefully', async () => {
      const propsWithMissingModel = {
        ...mockProps,
        availableModels: ['whisper-base']
      };
      
      // Create a controlled promise that rejects
      let rejectDownload: (error: Error) => void;
      const downloadPromise = new Promise<void>((_, reject) => {
        rejectDownload = reject;
      });
      
      mockProps.onDownloadModel.mockReturnValue(downloadPromise);
      
      render(<SettingsPanel {...propsWithMissingModel} />);
      
      const downloadButton = screen.getByTestId('download-whisper-small');
      
      // Click the button
      fireEvent.click(downloadButton);
      
      // Should show downloading state
      expect(screen.getByText('Downloading...')).toBeInTheDocument();
      
      // Reject the promise to simulate an error
      rejectDownload!(new Error('Download failed'));
      
      // Wait for the error to be handled and state to reset
      await waitFor(() => {
        expect(screen.queryByText('Downloading...')).not.toBeInTheDocument();
      });
      
      // Should show download button again
      expect(screen.getAllByText('Download').length).toBeGreaterThan(0);
    });

    it('handles delete errors gracefully', async () => {
      const originalConfirm = window.confirm;
      window.confirm = vi.fn().mockReturnValue(true);
      
      // Create a controlled promise that rejects
      let rejectDelete: (error: Error) => void;
      const deletePromise = new Promise<void>((_, reject) => {
        rejectDelete = reject;
      });
      
      mockProps.onDeleteModel.mockReturnValue(deletePromise);
      
      render(<SettingsPanel {...mockProps} />);
      
      const deleteButton = screen.getByTestId('delete-whisper-small');
      fireEvent.click(deleteButton);
      
      expect(mockProps.onDeleteModel).toHaveBeenCalledWith('whisper-small');
      
      // Reject the promise to simulate an error
      rejectDelete!(new Error('Delete failed'));
      
      // Wait for the error to be handled
      await waitFor(() => {
        expect(mockProps.onDeleteModel).toHaveBeenCalledWith('whisper-small');
      });
      
      window.confirm = originalConfirm;
    });
  });
});