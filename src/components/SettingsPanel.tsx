import React, { useState, useEffect } from 'react';
import { TranscriptionLanguage } from '../types/interfaces';

export interface AudioQuality {
  sampleRate: number;
  bitDepth: number;
  channels: number;
  label: string;
}

export interface SettingsPanelProps {
  currentLanguage: TranscriptionLanguage;
  currentAudioQuality: AudioQuality;
  currentStorageLocation: string;
  availableModels: string[];
  currentModel: string;
  onLanguageChange: (language: TranscriptionLanguage) => void;
  onAudioQualityChange: (quality: AudioQuality) => void;
  onStorageLocationChange: (location: string) => void;
  onModelChange: (model: string) => void;
  onBrowseStorageLocation: () => Promise<string | null>;
  onDownloadModel: (model: string) => Promise<void>;
  onDeleteModel: (model: string) => Promise<void>;
}

const AUDIO_QUALITY_PRESETS: AudioQuality[] = [
  { sampleRate: 16000, bitDepth: 16, channels: 1, label: 'Low (16kHz, 16-bit, Mono)' },
  { sampleRate: 44100, bitDepth: 16, channels: 1, label: 'Medium (44.1kHz, 16-bit, Mono)' },
  { sampleRate: 44100, bitDepth: 16, channels: 2, label: 'High (44.1kHz, 16-bit, Stereo)' },
  { sampleRate: 48000, bitDepth: 24, channels: 2, label: 'Ultra (48kHz, 24-bit, Stereo)' }
];

const AVAILABLE_MODELS = [
  { id: 'whisper-tiny', name: 'Tiny (39 MB)', description: 'Fastest, lowest accuracy' },
  { id: 'whisper-base', name: 'Base (74 MB)', description: 'Good balance of speed and accuracy' },
  { id: 'whisper-small', name: 'Small (244 MB)', description: 'Better accuracy, slower' },
  { id: 'whisper-medium', name: 'Medium (769 MB)', description: 'High accuracy, moderate speed' },
  { id: 'whisper-large', name: 'Large (1550 MB)', description: 'Highest accuracy, slowest' }
];

const SettingsPanel: React.FC<SettingsPanelProps> = ({
  currentLanguage,
  currentAudioQuality,
  currentStorageLocation,
  availableModels,
  currentModel,
  onLanguageChange,
  onAudioQualityChange,
  onStorageLocationChange,
  onModelChange,
  onBrowseStorageLocation,
  onDownloadModel,
  onDeleteModel
}) => {
  const [isDownloading, setIsDownloading] = useState<string | null>(null);
  const [downloadProgress, setDownloadProgress] = useState<{ [key: string]: number }>({});

  // Handle language selection change
  const handleLanguageChange = (event: React.ChangeEvent<HTMLSelectElement>) => {
    const language = event.target.value as TranscriptionLanguage;
    onLanguageChange(language);
  };

  // Handle audio quality change
  const handleAudioQualityChange = (event: React.ChangeEvent<HTMLSelectElement>) => {
    const selectedIndex = parseInt(event.target.value);
    const quality = AUDIO_QUALITY_PRESETS[selectedIndex];
    onAudioQualityChange(quality);
  };

  // Handle storage location browse
  const handleBrowseStorage = async () => {
    const newLocation = await onBrowseStorageLocation();
    if (newLocation) {
      onStorageLocationChange(newLocation);
    }
  };

  // Handle model download
  const handleDownloadModel = async (modelId: string) => {
    setIsDownloading(modelId);
    try {
      await onDownloadModel(modelId);
    } catch (error) {
      // Error is handled by parent component, just reset state
      console.error('Download failed:', error);
    } finally {
      setIsDownloading(null);
    }
  };

  // Handle model deletion
  const handleDeleteModel = async (modelId: string) => {
    if (window.confirm(`Are you sure you want to delete the ${modelId} model?`)) {
      try {
        await onDeleteModel(modelId);
      } catch (error) {
        // Error is handled by parent component
        console.error('Delete failed:', error);
      }
    }
  };

  // Get current audio quality index
  const getCurrentQualityIndex = (): number => {
    const index = AUDIO_QUALITY_PRESETS.findIndex(preset => 
      preset.sampleRate === currentAudioQuality.sampleRate &&
      preset.bitDepth === currentAudioQuality.bitDepth &&
      preset.channels === currentAudioQuality.channels
    );
    // If no preset matches, default to the first one (index 0)
    return index >= 0 ? index : 0;
  };

  return (
    <div className="settings-panel">
      <div className="settings-header">
        <h2>Settings</h2>
        <p>Configure transcription and recording preferences</p>
      </div>

      <div className="settings-sections">
        {/* Language Settings */}
        <div className="settings-section">
          <h3>Transcription Language</h3>
          <p className="section-description">
            Select the primary language for audio transcription
          </p>
          
          <div className="setting-item">
            <label htmlFor="language-select" className="setting-label">
              Language:
            </label>
            <select
              id="language-select"
              className="setting-select"
              value={currentLanguage}
              onChange={handleLanguageChange}
              data-testid="language-select"
            >
              <option value={TranscriptionLanguage.ENGLISH}>English</option>
              <option value={TranscriptionLanguage.GERMAN}>German (Deutsch)</option>
            </select>
          </div>

          <div className="language-info">
            <div className="info-item">
              <span className="info-label">Current Language:</span>
              <span className="info-value">
                {currentLanguage === TranscriptionLanguage.ENGLISH ? 'English' : 'German'}
              </span>
            </div>
          </div>
        </div>

        {/* Audio Quality Settings */}
        <div className="settings-section">
          <h3>Audio Quality</h3>
          <p className="section-description">
            Configure recording quality settings. Higher quality uses more storage space.
          </p>
          
          <div className="setting-item">
            <label htmlFor="quality-select" className="setting-label">
              Recording Quality:
            </label>
            <select
              id="quality-select"
              className="setting-select"
              value={getCurrentQualityIndex()}
              onChange={handleAudioQualityChange}
              data-testid="quality-select"
            >
              {AUDIO_QUALITY_PRESETS.map((preset, index) => (
                <option key={index} value={index}>
                  {preset.label}
                </option>
              ))}
            </select>
          </div>

          <div className="quality-info">
            <div className="info-grid">
              <div className="info-item">
                <span className="info-label">Sample Rate:</span>
                <span className="info-value">{currentAudioQuality.sampleRate} Hz</span>
              </div>
              <div className="info-item">
                <span className="info-label">Bit Depth:</span>
                <span className="info-value">{currentAudioQuality.bitDepth} bit</span>
              </div>
              <div className="info-item">
                <span className="info-label">Channels:</span>
                <span className="info-value">
                  {currentAudioQuality.channels === 1 ? 'Mono' : 'Stereo'}
                </span>
              </div>
            </div>
          </div>
        </div>

        {/* Storage Location Settings */}
        <div className="settings-section">
          <h3>Storage Location</h3>
          <p className="section-description">
            Choose where recordings and transcripts are saved
          </p>
          
          <div className="setting-item">
            <label htmlFor="storage-location" className="setting-label">
              Storage Path:
            </label>
            <div className="storage-input-group">
              <input
                id="storage-location"
                type="text"
                className="setting-input storage-input"
                value={currentStorageLocation}
                readOnly
                data-testid="storage-location-input"
              />
              <button
                className="browse-button"
                onClick={handleBrowseStorage}
                data-testid="browse-storage-button"
              >
                Browse
              </button>
            </div>
          </div>

          <div className="storage-info">
            <p className="info-note">
              Recordings will be saved in organized folders within this location
            </p>
          </div>
        </div>

        {/* Model Management Settings */}
        <div className="settings-section">
          <h3>Transcription Models</h3>
          <p className="section-description">
            Manage Whisper AI models for transcription. Larger models provide better accuracy.
          </p>
          
          <div className="setting-item">
            <label htmlFor="model-select" className="setting-label">
              Active Model:
            </label>
            <select
              id="model-select"
              className="setting-select"
              value={currentModel}
              onChange={(e) => onModelChange(e.target.value)}
              data-testid="model-select"
            >
              {availableModels.map(model => (
                <option key={model} value={model}>
                  {AVAILABLE_MODELS.find(m => m.id === model)?.name || model}
                </option>
              ))}
            </select>
          </div>

          <div className="models-management">
            <h4>Available Models</h4>
            <div className="models-list">
              {AVAILABLE_MODELS.map(model => {
                const isInstalled = availableModels.includes(model.id);
                const isActive = currentModel === model.id;
                const isDownloadingThis = isDownloading === model.id;
                
                return (
                  <div key={model.id} className="model-item">
                    <div className="model-info">
                      <div className="model-name">{model.name}</div>
                      <div className="model-description">{model.description}</div>
                    </div>
                    
                    <div className="model-status">
                      {isActive && <span className="status-badge active">Active</span>}
                      {isInstalled && !isActive && <span className="status-badge installed">Installed</span>}
                      {!isInstalled && <span className="status-badge not-installed">Not Installed</span>}
                    </div>
                    
                    <div className="model-actions">
                      {!isInstalled && (
                        <button
                          className="model-button download-button"
                          onClick={() => handleDownloadModel(model.id)}
                          disabled={isDownloadingThis}
                          data-testid={`download-${model.id}`}
                        >
                          {isDownloadingThis ? 'Downloading...' : 'Download'}
                        </button>
                      )}
                      
                      {isInstalled && !isActive && (
                        <button
                          className="model-button delete-button"
                          onClick={() => handleDeleteModel(model.id)}
                          data-testid={`delete-${model.id}`}
                        >
                          Delete
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

export default SettingsPanel;