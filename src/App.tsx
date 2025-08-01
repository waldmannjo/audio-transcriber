import React, { Component, ErrorInfo, ReactNode, useState, useEffect, useRef } from 'react';
import RecordingControls from './components/RecordingControls';
import RecordingsList from './components/RecordingsList';
import SettingsPanel from './components/SettingsPanel';
import { RecordingState, TranscriptionLanguage, RecordingEntry, ExportFormat } from './types/interfaces';
import type { AudioQuality } from './components/SettingsPanel';

// Error Boundary Component
interface ErrorBoundaryState {
  hasError: boolean;
  error?: Error;
  errorInfo?: ErrorInfo;
}

class ErrorBoundary extends Component<{ children: ReactNode }, ErrorBoundaryState> {
  constructor(props: { children: ReactNode }) {
    super(props);
    this.state = { hasError: false };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return { hasError: true, error };
  }

  componentDidCatch(error: Error, errorInfo: ErrorInfo) {
    console.error('React Error Boundary caught an error:', error, errorInfo);
    this.setState({ error, errorInfo });
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="error-boundary">
          <div className="error-content">
            <h2>Something went wrong</h2>
            <p>The application encountered an unexpected error.</p>
            <details className="error-details">
              <summary>Error Details</summary>
              <pre>{this.state.error?.toString()}</pre>
              <pre>{this.state.errorInfo?.componentStack}</pre>
            </details>
            <button 
              onClick={() => window.location.reload()}
              className="error-reload-btn"
            >
              Reload Application
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}

// Main App Component
const App: React.FC = () => {
  console.log('App component rendering...');
  
  const [currentView, setCurrentView] = useState<'recorder' | 'recordings' | 'settings'>('recorder');
  const mockIntervalRef = useRef<NodeJS.Timeout | null>(null);
  
  // Recording state
  const [recordingState, setRecordingState] = useState<RecordingState>(RecordingState.IDLE);
  const [currentDuration, setCurrentDuration] = useState(0);
  const [recordings, setRecordings] = useState<RecordingEntry[]>([]);
  const [transcripts, setTranscripts] = useState<{ [recordingId: string]: any }>({});
  const [transcriptionProgress, setTranscriptionProgress] = useState<{ [recordingId: string]: number }>({});
  
  // Settings state
  const [currentLanguage, setCurrentLanguage] = useState<TranscriptionLanguage>(TranscriptionLanguage.ENGLISH);
  const [currentAudioQuality, setCurrentAudioQuality] = useState<AudioQuality>({
    sampleRate: 44100,
    bitDepth: 16,
    channels: 2,
    label: 'High (44.1kHz, 16-bit, Stereo)'
  });
  const [currentStorageLocation, setCurrentStorageLocation] = useState('/home/user/recordings');
  const [availableModels, setAvailableModels] = useState(['whisper-base']);
  const [currentModel, setCurrentModel] = useState('whisper-base');

  useEffect(() => {
    // Debug electronAPI availability
    console.log('Checking electronAPI availability...');
    console.log('window.electronAPI:', window.electronAPI);
    console.log('typeof window.electronAPI:', typeof window.electronAPI);
    
    // Set up IPC event listeners for recording events
    if (window.electronAPI) {
      console.log('Setting up IPC event listeners');
      
      // Recording state events
      window.electronAPI.onRecordingStarted(() => {
        console.log('Recording started event received');
        setRecordingState(RecordingState.RECORDING);
        setCurrentDuration(0);
      });

      window.electronAPI.onRecordingStopped((filePath: string) => {
        console.log('Recording stopped event received:', filePath);
        setRecordingState(RecordingState.IDLE);
      });

      window.electronAPI.onRecordingDurationUpdate((duration: number) => {
        console.log('Duration update received:', duration);
        setCurrentDuration(duration);
      });

      window.electronAPI.onRecordingError((error: string) => {
        console.error('Recording error received:', error);
        setRecordingState(RecordingState.ERROR);
      });
    } else {
      console.warn('ElectronAPI not available - app will use mock behavior');
    }

    // Cleanup interval on unmount
    return () => {
      if (mockIntervalRef.current) {
        clearInterval(mockIntervalRef.current);
        mockIntervalRef.current = null;
        console.log('Cleanup: Mock recording interval cleared on unmount');
      }
    };
  }, []);

  useEffect(() => {
    // Initialize with some sample data for demonstration
    const sampleRecordings: RecordingEntry[] = [
      {
        id: '1',
        timestamp: new Date(Date.now() - 3600000), // 1 hour ago
        duration: 120,
        audioFilePath: '/recordings/sample1.wav',
        transcriptFilePath: '/recordings/sample1.txt',
        language: TranscriptionLanguage.ENGLISH,
        title: 'Sample Recording 1'
      },
      {
        id: '2',
        timestamp: new Date(Date.now() - 7200000), // 2 hours ago
        duration: 85,
        audioFilePath: '/recordings/sample2.wav',
        language: TranscriptionLanguage.ENGLISH,
        title: 'Sample Recording 2'
      }
    ];
    setRecordings(sampleRecordings);
  }, []);

  // Recording control handlers
  const handleStartRecording = async () => {
    console.log('Starting recording...');
    try {
      if (window.electronAPI) {
        await window.electronAPI.startRecording();
        console.log('Recording started via IPC');
      } else {
        console.warn('ElectronAPI not available, using mock behavior');
        setRecordingState(RecordingState.RECORDING);
        setCurrentDuration(0);
        
        // Mock timer for fallback
        mockIntervalRef.current = setInterval(() => {
          setCurrentDuration(prev => {
            if (prev >= 300) { // Auto-stop after 5 minutes
              if (mockIntervalRef.current) {
                clearInterval(mockIntervalRef.current);
                mockIntervalRef.current = null;
              }
              handleStopRecording();
              return prev;
            }
            return prev + 1;
          });
        }, 1000);
      }
    } catch (error) {
      console.error('Failed to start recording:', error);
      setRecordingState(RecordingState.ERROR);
    }
  };

  const handleStopRecording = async () => {
    console.log('Stopping recording...');
    try {
      if (window.electronAPI) {
        const filePath = await window.electronAPI.stopRecording();
        console.log('Recording stopped via IPC, file path:', filePath);
        
        // Add new recording to list
        const newRecording: RecordingEntry = {
          id: Date.now().toString(),
          timestamp: new Date(),
          duration: currentDuration,
          audioFilePath: filePath,
          language: currentLanguage,
          title: `Recording ${recordings.length + 1}`
        };
        
        setRecordings(prev => [newRecording, ...prev]);
      } else {
        console.warn('ElectronAPI not available, using mock behavior');
        
        // Clear mock timer
        if (mockIntervalRef.current) {
          clearInterval(mockIntervalRef.current);
          mockIntervalRef.current = null;
          console.log('Mock recording interval cleared');
        }
        
        setRecordingState(RecordingState.STOPPING);
        
        // Add new recording to list
        const newRecording: RecordingEntry = {
          id: Date.now().toString(),
          timestamp: new Date(),
          duration: currentDuration,
          audioFilePath: `/recordings/recording_${Date.now()}.wav`,
          language: currentLanguage,
          title: `Recording ${recordings.length + 1}`
        };
        
        setTimeout(() => {
          setRecordingState(RecordingState.IDLE);
          setRecordings(prev => [newRecording, ...prev]);
          setCurrentDuration(0); // Reset duration to 0 after recording is saved
        }, 1000);
      }
    } catch (error) {
      console.error('Failed to stop recording:', error);
      setRecordingState(RecordingState.ERROR);
    }
  };

  // Recordings list handlers
  const handleDeleteRecording = (id: string) => {
    console.log('Deleting recording:', id);
    setRecordings(prev => prev.filter(r => r.id !== id));
  };

  const handleTranscribeRecording = (id: string, language: 'en' | 'de') => {
    console.log('Transcribing recording:', id, 'in language:', language);
    setTranscriptionProgress(prev => ({ ...prev, [id]: 0 }));
    
    // Simulate transcription progress
    const interval = setInterval(() => {
      setTranscriptionProgress(prev => {
        const currentProgress = prev[id] || 0;
        if (currentProgress >= 100) {
          clearInterval(interval);
          // Add mock transcript
          setTranscripts(prevTranscripts => ({
            ...prevTranscripts,
            [id]: {
              recordingId: id,
              language: language,
              model: currentModel,
              confidence: 0.95,
              processingTime: 2.5,
              fullText: 'This is a sample transcription of the audio recording.',
              segments: [],
              createdAt: new Date().toISOString()
            }
          }));
          return prev;
        }
        return { ...prev, [id]: currentProgress + 10 };
      });
    }, 200);
  };

  const handleExportTranscript = (id: string, format: ExportFormat) => {
    console.log('Exporting transcript:', id, 'as:', format);
  };

  // Settings handlers
  const handleLanguageChange = (language: TranscriptionLanguage) => {
    setCurrentLanguage(language);
    console.log('Language changed to:', language);
  };

  const handleAudioQualityChange = (quality: AudioQuality) => {
    setCurrentAudioQuality(quality);
    console.log('Audio quality changed to:', quality);
  };

  const handleStorageLocationChange = (location: string) => {
    setCurrentStorageLocation(location);
    console.log('Storage location changed to:', location);
  };

  const handleModelChange = (model: string) => {
    setCurrentModel(model);
    console.log('Model changed to:', model);
  };

  const handleBrowseStorageLocation = async (): Promise<string | null> => {
    // Simulate file dialog
    return new Promise(resolve => {
      setTimeout(() => {
        const newPath = '/new/storage/path';
        resolve(newPath);
      }, 500);
    });
  };

  const handleDownloadModel = async (model: string): Promise<void> => {
    console.log('Downloading model:', model);
    // Simulate download
    return new Promise((resolve, reject) => {
      setTimeout(() => {
        if (Math.random() > 0.2) { // 80% success rate
          setAvailableModels(prev => [...prev, model]);
          resolve();
        } else {
          reject(new Error('Download failed'));
        }
      }, 2000);
    });
  };

  const handleDeleteModel = async (model: string): Promise<void> => {
    console.log('Deleting model:', model);
    // Simulate deletion
    return new Promise((resolve, reject) => {
      setTimeout(() => {
        if (Math.random() > 0.1) { // 90% success rate
          setAvailableModels(prev => prev.filter(m => m !== model));
          resolve();
        } else {
          reject(new Error('Delete failed'));
        }
      }, 1000);
    });
  };

  return (
    <ErrorBoundary>
      <div className="app">
        <header className="app-header">
          <h1>Audio Recorder & Transcriber</h1>
          <p>Record system audio and transcribe it to text</p>
          
          {/* Navigation */}
          <nav className="app-nav">
            <button 
              onClick={() => setCurrentView('recorder')}
              className={`nav-button ${currentView === 'recorder' ? 'active' : ''}`}
            >
              Recorder
            </button>
            <button 
              onClick={() => setCurrentView('recordings')}
              className={`nav-button ${currentView === 'recordings' ? 'active' : ''}`}
            >
              Recordings ({recordings.length})
            </button>
            <button 
              onClick={() => setCurrentView('settings')}
              className={`nav-button ${currentView === 'settings' ? 'active' : ''}`}
            >
              Settings
            </button>
          </nav>
        </header>
        
        <main className="app-main">
          {currentView === 'recorder' && (
            <RecordingControls
              recordingState={recordingState}
              currentDuration={currentDuration}
              onStartRecording={handleStartRecording}
              onStopRecording={handleStopRecording}
            />
          )}
          
          {currentView === 'recordings' && (
            <RecordingsList
              recordings={recordings}
              transcripts={transcripts}
              transcriptionProgress={transcriptionProgress}
              onDeleteRecording={handleDeleteRecording}
              onTranscribeRecording={handleTranscribeRecording}
              onExportTranscript={handleExportTranscript}
            />
          )}
          
          {currentView === 'settings' && (
            <SettingsPanel
              currentLanguage={currentLanguage}
              currentAudioQuality={currentAudioQuality}
              currentStorageLocation={currentStorageLocation}
              availableModels={availableModels}
              currentModel={currentModel}
              onLanguageChange={handleLanguageChange}
              onAudioQualityChange={handleAudioQualityChange}
              onStorageLocationChange={handleStorageLocationChange}
              onModelChange={handleModelChange}
              onBrowseStorageLocation={handleBrowseStorageLocation}
              onDownloadModel={handleDownloadModel}
              onDeleteModel={handleDeleteModel}
            />
          )}
        </main>
      </div>
    </ErrorBoundary>
  );
};

export default App;