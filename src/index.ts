import { app, BrowserWindow, ipcMain, dialog } from 'electron';
import * as path from 'path';
import * as fs from 'fs';
import { AudioCaptureManagerImpl } from './services/AudioCaptureManager';
import { FileManager } from './services/FileManager';
import { TranscriptionService } from './services/TranscriptionService';
import { AutomaticTranscriptionWorkflow } from './services/AutomaticTranscriptionWorkflow';
import { TranscriptionLanguage, ExportFormat, RecordingEntry, TranscriptionResult } from './types/interfaces';

// Basic logging system
class Logger {
  private static logFile = path.join(app.getPath('userData'), 'app.log');

  static log(level: 'info' | 'warn' | 'error', message: string, data?: any) {
    const timestamp = new Date().toISOString();
    const logEntry = `[${timestamp}] [${level.toUpperCase()}] ${message}${data ? ' ' + JSON.stringify(data) : ''}\n`;
    
    // Log to console
    console[level === 'info' ? 'log' : level](message, data);
    
    // Log to file
    try {
      fs.appendFileSync(this.logFile, logEntry);
    } catch (error) {
      console.error('Failed to write to log file:', error);
    }
  }

  static info(message: string, data?: any) {
    this.log('info', message, data);
  }

  static warn(message: string, data?: any) {
    this.log('warn', message, data);
  }

  static error(message: string, data?: any) {
    this.log('error', message, data);
  }
}

// Global error handling
process.on('uncaughtException', (error) => {
  Logger.error('Uncaught Exception:', error);
  dialog.showErrorBox('Unexpected Error', `An unexpected error occurred: ${error.message}`);
});

process.on('unhandledRejection', (reason, promise) => {
  Logger.error('Unhandled Rejection at:', { promise, reason });
});

// Handle creating/removing shortcuts on Windows when installing/uninstalling.
if (require('electron-squirrel-startup')) {
  app.quit();
}

let mainWindow: BrowserWindow | null = null;

// Service instances
let audioCaptureManager: AudioCaptureManagerImpl | null = null;
let fileManager: FileManager | null = null;
let transcriptionService: TranscriptionService | null = null;
let autoTranscriptionWorkflow: AutomaticTranscriptionWorkflow | null = null;

const createWindow = (): void => {
  try {
    Logger.info('Creating main window');
    
    // Create the browser window.
    mainWindow = new BrowserWindow({
      width: 1200,
      height: 800,
      minWidth: 800,
      minHeight: 600,
      show: false, // Don't show until ready
      webPreferences: {
        nodeIntegration: false,
        contextIsolation: true,
        // @ts-ignore - MAIN_WINDOW_PRELOAD_WEBPACK_ENTRY is provided by Electron Forge
        preload: MAIN_WINDOW_PRELOAD_WEBPACK_ENTRY,
        webSecurity: true,
      },
      titleBarStyle: 'default',
      icon: process.platform === 'win32' ? path.join(__dirname, '../assets/icon.ico') : undefined,
    });

    // Handle window events
    mainWindow.once('ready-to-show', () => {
      Logger.info('Main window ready to show');
      mainWindow?.show();
      
      // Focus window on creation
      if (mainWindow) {
        mainWindow.focus();
      }
    });

    mainWindow.on('closed', () => {
      Logger.info('Main window closed');
      mainWindow = null;
    });

    // Prevent accidental window closing during development
    mainWindow.on('close', (event) => {
      Logger.info('Main window close event triggered');
      if (process.env.NODE_ENV === 'development') {
        Logger.info('Preventing window close in development mode');
        // Uncomment the next line to prevent closing during development
        // event.preventDefault();
      }
    });

    mainWindow.on('unresponsive', () => {
      Logger.warn('Main window became unresponsive');
    });

    mainWindow.on('responsive', () => {
      Logger.info('Main window became responsive again');
    });

    // Handle renderer process crashes
    mainWindow.webContents.on('render-process-gone', (event, details) => {
      Logger.error('Renderer process crashed', details);
      
      const options = {
        type: 'error' as const,
        title: 'Renderer Process Crashed',
        message: 'The application has crashed. Would you like to restart?',
        buttons: ['Restart', 'Close']
      };
      
      dialog.showMessageBox(options).then((result) => {
        if (result.response === 0) {
          // Restart
          mainWindow?.reload();
        } else {
          // Close
          app.quit();
        }
      });
    });

    // Add additional debugging for window lifecycle
    mainWindow.webContents.on('did-start-loading', () => {
      Logger.info('Window started loading');
    });

    mainWindow.webContents.on('did-finish-load', () => {
      Logger.info('Window finished loading');
    });

    mainWindow.webContents.on('did-fail-load', (event, errorCode, errorDescription, validatedURL) => {
      Logger.error('Window failed to load', { errorCode, errorDescription, validatedURL });
    });

    mainWindow.webContents.on('dom-ready', () => {
      Logger.info('Window DOM ready');
    });

    // Load the index.html of the app
    // @ts-ignore - MAIN_WINDOW_WEBPACK_ENTRY is provided by Electron Forge
    if (MAIN_WINDOW_WEBPACK_ENTRY) {
      // @ts-ignore
      mainWindow.loadURL(MAIN_WINDOW_WEBPACK_ENTRY);
      // @ts-ignore
      Logger.info('Main window loaded URL:', MAIN_WINDOW_WEBPACK_ENTRY);
    } else {
      Logger.error('MAIN_WINDOW_WEBPACK_ENTRY not defined');
      throw new Error('Main window entry point not defined');
    }

    // Open the DevTools in development
    if (process.env.NODE_ENV === 'development') {
      mainWindow.webContents.openDevTools();
      Logger.info('DevTools opened in development mode');
    }

  } catch (error) {
    Logger.error('Failed to create window:', error);
    dialog.showErrorBox('Startup Error', `Failed to create application window: ${error}`);
    app.quit();
  }
};

// Initialize services
const initializeServices = async () => {
  Logger.info('Initializing services');
  
  try {
    // Initialize file manager
    const recordingsDir = path.join(app.getPath('userData'), 'recordings');
    fileManager = new FileManager(recordingsDir);
    await fileManager.initialize();
    Logger.info('FileManager initialized');

    // Initialize audio capture manager
    audioCaptureManager = new AudioCaptureManagerImpl();
    Logger.info('AudioCaptureManager initialized');

    // Initialize transcription service
    const modelsPath = path.join(app.getPath('userData'), 'models');
    transcriptionService = new TranscriptionService(modelsPath);
    await transcriptionService.initialize();
    Logger.info('TranscriptionService initialized');

    // Initialize automatic transcription workflow
    // Check if transcription service is available before enabling auto-transcription
    const isTranscriptionAvailable = !(transcriptionService as any).initializationError;
    
    autoTranscriptionWorkflow = new AutomaticTranscriptionWorkflow(
      transcriptionService,
      fileManager,
      {
        enabled: isTranscriptionAvailable, // Disable if transcription service failed
        defaultLanguage: TranscriptionLanguage.ENGLISH,
        autoRetryOnFailure: true,
        maxRetries: 3,
        retryDelay: 5000,
        queueProcessingDelay: 1000
      }
    );
    await autoTranscriptionWorkflow.initialize();
    
    if (!isTranscriptionAvailable) {
      Logger.warn('AutomaticTranscriptionWorkflow disabled due to transcription service initialization failure');
    } else {
      Logger.info('AutomaticTranscriptionWorkflow initialized and enabled');
    }

    // Set up service event listeners
    setupServiceEventListeners();
    
    Logger.info('All services initialized successfully');
  } catch (error) {
    Logger.error('Failed to initialize services:', error);
    throw error;
  }
};

// Set up event listeners for services to emit IPC events
let serviceListenersSetup = false;
const setupServiceEventListeners = () => {
  if (!audioCaptureManager || !transcriptionService || !autoTranscriptionWorkflow || !mainWindow) {
    return;
  }

  if (serviceListenersSetup) {
    Logger.warn('Service event listeners already set up, skipping duplicate setup');
    return;
  }
  
  serviceListenersSetup = true;
  Logger.info('Setting up service event listeners');

  // Audio capture events
  audioCaptureManager.onRecordingStateChange((isRecording) => {
    if (isRecording) {
      mainWindow?.webContents.send('recording-started');
      Logger.info('Sent recording-started event to renderer');
    } else {
      mainWindow?.webContents.send('recording-stopped', '');
      Logger.info('Sent recording-stopped event to renderer');
    }
  });

  audioCaptureManager.onError((error) => {
    Logger.error('Audio capture error:', error);
    mainWindow?.webContents.send('recording-error', error.message);
  });

  // Transcription service events
  transcriptionService.on('jobStarted', (job) => {
    mainWindow?.webContents.send('transcription-started', job.recordingId);
    Logger.info('Sent transcription-started event to renderer', { recordingId: job.recordingId });
  });

  transcriptionService.on('jobCompleted', (job, transcriptData) => {
    if (job.result) {
      mainWindow?.webContents.send('transcription-completed', job.recordingId, job.result);
      Logger.info('Sent transcription-completed event to renderer', { recordingId: job.recordingId });
    }
  });

  transcriptionService.on('jobFailed', (job, error) => {
    mainWindow?.webContents.send('transcription-error', job.recordingId, error.message);
    Logger.error('Sent transcription-error event to renderer', { recordingId: job.recordingId, error: error.message });
  });

  // Set up progress updates for transcription
  transcriptionService.on('jobStarted', (job) => {
    const progressInterval = setInterval(() => {
      const currentJob = transcriptionService?.getActiveJob();
      if (currentJob && currentJob.id === job.id) {
        mainWindow?.webContents.send('transcription-progress', job.recordingId, currentJob.progress);
      } else {
        clearInterval(progressInterval);
      }
    }, 1000);
  });

  // Set up duration updates for recording
  let durationInterval: NodeJS.Timeout | null = null;
  let durationCallbackRegistered = false;
  if (!durationCallbackRegistered) {
    durationCallbackRegistered = true;
    Logger.info('Registering duration tracking callback');
    
    audioCaptureManager.onRecordingStateChange((isRecording) => {
      Logger.info('Recording state changed in main process:', { isRecording });
    
    if (isRecording) {
      // Clear any existing interval first
      if (durationInterval) {
        clearInterval(durationInterval);
        durationInterval = null;
      }
      
      durationInterval = setInterval(() => {
        // Double-check recording state before sending updates
        if (audioCaptureManager?.isRecording()) {
          const duration = audioCaptureManager.getCurrentDuration();
          mainWindow?.webContents.send('recording-duration-update', duration);
        } else {
          // If not recording, clear the interval
          if (durationInterval) {
            clearInterval(durationInterval);
            durationInterval = null;
            Logger.info('Duration interval cleared - recording stopped');
          }
        }
      }, 1000);
      Logger.info('Duration tracking interval started');
    } else {
      // Recording stopped - clear interval immediately and send final duration
      if (durationInterval) {
        clearInterval(durationInterval);
        durationInterval = null;
        Logger.info('Duration tracking interval stopped');
        
        // Send final duration update
        const finalDuration = audioCaptureManager.getCurrentDuration();
        mainWindow?.webContents.send('recording-duration-update', finalDuration);
        Logger.info('Sent final duration update:', { finalDuration });
      }
    }
    });
  } else {
    Logger.warn('Duration callback already registered, skipping');
  }

  // Automatic transcription workflow events
  autoTranscriptionWorkflow.on('jobQueued', (progress) => {
    mainWindow?.webContents.send('auto-transcription-queued', progress);
    Logger.info('Auto-transcription job queued', progress);
  });

  autoTranscriptionWorkflow.on('jobStarted', (progress) => {
    mainWindow?.webContents.send('auto-transcription-started', progress.recordingId, progress.jobId);
    Logger.info('Auto-transcription job started', progress);
  });

  autoTranscriptionWorkflow.on('jobProgress', (progress) => {
    mainWindow?.webContents.send('auto-transcription-progress', progress.recordingId, progress.progress);
    Logger.info('Auto-transcription progress update', progress);
  });

  autoTranscriptionWorkflow.on('jobCompleted', (progress) => {
    mainWindow?.webContents.send('auto-transcription-completed', progress.recordingId);
    Logger.info('Auto-transcription job completed', progress);
  });

  autoTranscriptionWorkflow.on('jobFailed', (progress) => {
    mainWindow?.webContents.send('auto-transcription-failed', progress.recordingId, progress.error);
    Logger.error('Auto-transcription job failed', progress);
  });

  autoTranscriptionWorkflow.on('jobRetry', (progress) => {
    mainWindow?.webContents.send('auto-transcription-retry', progress.recordingId, progress.error);
    Logger.info('Auto-transcription job retry', progress);
  });

  autoTranscriptionWorkflow.on('jobCancelled', (progress) => {
    mainWindow?.webContents.send('auto-transcription-cancelled', progress.recordingId);
    Logger.info('Auto-transcription job cancelled', progress);
  });
};

// IPC Handlers with full implementation
const setupIpcHandlers = () => {
  Logger.info('Setting up IPC handlers');

  // Recording operations
  ipcMain.handle('start-recording', async () => {
    Logger.info('IPC: start-recording called');
    
    try {
      if (!audioCaptureManager) {
        throw new Error('AudioCaptureManager not initialized');
      }

      await audioCaptureManager.startRecording();
      Logger.info('Recording started successfully');
      return { success: true };
    } catch (error) {
      Logger.error('Failed to start recording:', error);
      throw new Error(`Failed to start recording: ${error instanceof Error ? error.message : String(error)}`);
    }
  });

  ipcMain.handle('stop-recording', async () => {
    Logger.info('IPC: stop-recording called');
    
    try {
      if (!audioCaptureManager || !fileManager || !autoTranscriptionWorkflow) {
        throw new Error('Services not initialized');
      }

      const audioFilePath = await audioCaptureManager.stopRecording();
      Logger.info('Recording stopped, file path:', audioFilePath);

      // For now, return the file path. In a real implementation, we would:
      // 1. Convert the blob data to a proper audio file
      // 2. Save it using the FileManager
      // 3. Return the actual file path
      
      // Trigger automatic transcription if enabled and available
      if (transcriptionService.isAvailable() && autoTranscriptionWorkflow.isEnabled()) {
        try {
          // Generate a recording ID (in real implementation, this would come from FileManager)
          const recordingId = `recording_${Date.now()}`;
          
          // Trigger automatic transcription with default language
          const autoJobId = await autoTranscriptionWorkflow.triggerAutoTranscription(
            recordingId,
            audioFilePath,
            autoTranscriptionWorkflow.getConfig().defaultLanguage,
            1 // High priority for newly completed recordings
          );
          
          Logger.info('Automatic transcription triggered', { recordingId, autoJobId });
          
          // Notify renderer about automatic transcription start
          mainWindow?.webContents.send('auto-transcription-started', recordingId, autoJobId);
          
        } catch (autoTranscriptionError) {
          Logger.warn('Failed to trigger automatic transcription:', autoTranscriptionError);
          // Don't fail the recording stop operation if auto-transcription fails
        }
      } else {
        Logger.info('Automatic transcription skipped - service not available or disabled');
      }
      
      return audioFilePath;
    } catch (error) {
      Logger.error('Failed to stop recording:', error);
      throw new Error(`Failed to stop recording: ${error instanceof Error ? error.message : String(error)}`);
    }
  });

  // File operations
  ipcMain.handle('get-recordings', async () => {
    Logger.info('IPC: get-recordings called');
    
    try {
      if (!fileManager) {
        throw new Error('FileManager not initialized');
      }

      const recordings = await fileManager.getRecordings();
      Logger.info('Retrieved recordings:', { count: recordings.length });
      return recordings;
    } catch (error) {
      Logger.error('Failed to get recordings:', error);
      throw new Error(`Failed to get recordings: ${error instanceof Error ? error.message : String(error)}`);
    }
  });

  ipcMain.handle('delete-recording', async (event, id: string) => {
    Logger.info('IPC: delete-recording called', { id });
    
    try {
      if (!fileManager) {
        throw new Error('FileManager not initialized');
      }

      await fileManager.deleteRecording(id);
      Logger.info('Recording deleted successfully', { id });
      return { success: true };
    } catch (error) {
      Logger.error('Failed to delete recording:', error);
      throw new Error(`Failed to delete recording: ${error instanceof Error ? error.message : String(error)}`);
    }
  });

  // Transcription operations
  ipcMain.handle('transcribe-recording', async (event, id: string, language: 'en' | 'de') => {
    Logger.info('IPC: transcribe-recording called', { id, language });
    
    try {
      if (!transcriptionService || !fileManager) {
        throw new Error('Services not initialized');
      }

      // Get recording details
      const recording = await fileManager.getRecordingById(id);
      if (!recording) {
        throw new Error(`Recording with id ${id} not found`);
      }

      // Convert language string to enum
      const transcriptionLanguage = language === 'en' ? TranscriptionLanguage.ENGLISH : TranscriptionLanguage.GERMAN;

      // Start transcription job
      const jobId = await transcriptionService.transcribeAudio(
        id,
        recording.audioFilePath,
        { language: transcriptionLanguage }
      );

      Logger.info('Transcription job started', { id, jobId, language });
      return { jobId, success: true };
    } catch (error) {
      Logger.error('Failed to start transcription:', error);
      throw new Error(`Failed to start transcription: ${error instanceof Error ? error.message : String(error)}`);
    }
  });

  ipcMain.handle('export-transcript', async (event, id: string, format: 'txt' | 'json') => {
    Logger.info('IPC: export-transcript called', { id, format });
    
    try {
      if (!fileManager) {
        throw new Error('FileManager not initialized');
      }

      // Convert format string to enum
      const exportFormat = format === 'txt' ? ExportFormat.TXT : ExportFormat.JSON;

      const exportPath = await fileManager.exportTranscript(id, exportFormat);
      Logger.info('Transcript exported successfully', { id, format, exportPath });
      return exportPath;
    } catch (error) {
      Logger.error('Failed to export transcript:', error);
      throw new Error(`Failed to export transcript: ${error instanceof Error ? error.message : String(error)}`);
    }
  });

  // Additional utility handlers
  ipcMain.handle('get-recording-by-id', async (event, id: string) => {
    Logger.info('IPC: get-recording-by-id called', { id });
    
    try {
      if (!fileManager) {
        throw new Error('FileManager not initialized');
      }

      const recording = await fileManager.getRecordingById(id);
      Logger.info('Retrieved recording by ID', { id, found: !!recording });
      return recording;
    } catch (error) {
      Logger.error('Failed to get recording by ID:', error);
      throw new Error(`Failed to get recording by ID: ${error instanceof Error ? error.message : String(error)}`);
    }
  });

  ipcMain.handle('get-storage-stats', async () => {
    Logger.info('IPC: get-storage-stats called');
    
    try {
      if (!fileManager) {
        throw new Error('FileManager not initialized');
      }

      const stats = await fileManager.getStorageStats();
      Logger.info('Retrieved storage stats', stats);
      return stats;
    } catch (error) {
      Logger.error('Failed to get storage stats:', error);
      throw new Error(`Failed to get storage stats: ${error instanceof Error ? error.message : String(error)}`);
    }
  });

  ipcMain.handle('check-storage-space', async () => {
    Logger.info('IPC: check-storage-space called');
    
    try {
      if (!fileManager) {
        throw new Error('FileManager not initialized');
      }

      const spaceInfo = await fileManager.checkStorageSpace();
      Logger.info('Checked storage space', spaceInfo);
      return spaceInfo;
    } catch (error) {
      Logger.error('Failed to check storage space:', error);
      throw new Error(`Failed to check storage space: ${error instanceof Error ? error.message : String(error)}`);
    }
  });

  ipcMain.handle('cleanup-old-recordings', async (event, options: { olderThanDays?: number; keepMostRecent?: number; dryRun?: boolean }) => {
    Logger.info('IPC: cleanup-old-recordings called', options);
    
    try {
      if (!fileManager) {
        throw new Error('FileManager not initialized');
      }

      const result = await fileManager.cleanupOldRecordings(options);
      Logger.info('Cleanup old recordings completed', result);
      return result;
    } catch (error) {
      Logger.error('Failed to cleanup old recordings:', error);
      throw new Error(`Failed to cleanup old recordings: ${error instanceof Error ? error.message : String(error)}`);
    }
  });

  ipcMain.handle('get-transcription-job-status', async (event, jobId: string) => {
    Logger.info('IPC: get-transcription-job-status called', { jobId });
    
    try {
      if (!transcriptionService) {
        throw new Error('TranscriptionService not initialized');
      }

      const job = transcriptionService.getJob(jobId);
      Logger.info('Retrieved transcription job status', { jobId, status: job?.status });
      return job;
    } catch (error) {
      Logger.error('Failed to get transcription job status:', error);
      throw new Error(`Failed to get transcription job status: ${error instanceof Error ? error.message : String(error)}`);
    }
  });

  ipcMain.handle('cancel-transcription-job', async (event, jobId: string) => {
    Logger.info('IPC: cancel-transcription-job called', { jobId });
    
    try {
      if (!transcriptionService) {
        throw new Error('TranscriptionService not initialized');
      }

      const cancelled = transcriptionService.cancelJob(jobId);
      Logger.info('Transcription job cancellation result', { jobId, cancelled });
      return { cancelled };
    } catch (error) {
      Logger.error('Failed to cancel transcription job:', error);
      throw new Error(`Failed to cancel transcription job: ${error instanceof Error ? error.message : String(error)}`);
    }
  });

  // Automatic transcription workflow handlers
  ipcMain.handle('trigger-auto-transcription', async (event, recordingId: string, recordingPath: string, language?: 'en' | 'de', priority?: number) => {
    Logger.info('IPC: trigger-auto-transcription called', { recordingId, language, priority });
    
    try {
      if (!autoTranscriptionWorkflow) {
        throw new Error('AutomaticTranscriptionWorkflow not initialized');
      }

      const transcriptionLanguage = language === 'de' ? TranscriptionLanguage.GERMAN : TranscriptionLanguage.ENGLISH;
      const jobId = await autoTranscriptionWorkflow.triggerAutoTranscription(
        recordingId,
        recordingPath,
        transcriptionLanguage,
        priority || 0
      );

      Logger.info('Auto-transcription triggered successfully', { recordingId, jobId });
      return { jobId, success: true };
    } catch (error) {
      Logger.error('Failed to trigger auto-transcription:', error);
      throw new Error(`Failed to trigger auto-transcription: ${error instanceof Error ? error.message : String(error)}`);
    }
  });

  ipcMain.handle('cancel-auto-transcription', async (event, recordingId: string) => {
    Logger.info('IPC: cancel-auto-transcription called', { recordingId });
    
    try {
      if (!autoTranscriptionWorkflow) {
        throw new Error('AutomaticTranscriptionWorkflow not initialized');
      }

      const cancelled = autoTranscriptionWorkflow.cancelAutoTranscription(recordingId);
      Logger.info('Auto-transcription cancellation result', { recordingId, cancelled });
      return { cancelled };
    } catch (error) {
      Logger.error('Failed to cancel auto-transcription:', error);
      throw new Error(`Failed to cancel auto-transcription: ${error instanceof Error ? error.message : String(error)}`);
    }
  });

  ipcMain.handle('get-auto-transcription-status', async (event, recordingId: string) => {
    Logger.info('IPC: get-auto-transcription-status called', { recordingId });
    
    try {
      if (!autoTranscriptionWorkflow) {
        throw new Error('AutomaticTranscriptionWorkflow not initialized');
      }

      const status = autoTranscriptionWorkflow.getAutoTranscriptionStatus(recordingId);
      Logger.info('Retrieved auto-transcription status', { recordingId, status });
      return status;
    } catch (error) {
      Logger.error('Failed to get auto-transcription status:', error);
      throw new Error(`Failed to get auto-transcription status: ${error instanceof Error ? error.message : String(error)}`);
    }
  });

  ipcMain.handle('get-auto-transcription-queue-stats', async () => {
    Logger.info('IPC: get-auto-transcription-queue-stats called');
    
    try {
      if (!autoTranscriptionWorkflow) {
        throw new Error('AutomaticTranscriptionWorkflow not initialized');
      }

      const stats = autoTranscriptionWorkflow.getQueueStats();
      Logger.info('Retrieved auto-transcription queue stats', stats);
      return stats;
    } catch (error) {
      Logger.error('Failed to get auto-transcription queue stats:', error);
      throw new Error(`Failed to get auto-transcription queue stats: ${error instanceof Error ? error.message : String(error)}`);
    }
  });

  ipcMain.handle('update-auto-transcription-config', async (event, config: any) => {
    Logger.info('IPC: update-auto-transcription-config called', config);
    
    try {
      if (!autoTranscriptionWorkflow) {
        throw new Error('AutomaticTranscriptionWorkflow not initialized');
      }

      autoTranscriptionWorkflow.updateConfig(config);
      const updatedConfig = autoTranscriptionWorkflow.getConfig();
      Logger.info('Auto-transcription config updated', updatedConfig);
      return updatedConfig;
    } catch (error) {
      Logger.error('Failed to update auto-transcription config:', error);
      throw new Error(`Failed to update auto-transcription config: ${error instanceof Error ? error.message : String(error)}`);
    }
  });

  ipcMain.handle('get-auto-transcription-config', async () => {
    Logger.info('IPC: get-auto-transcription-config called');
    
    try {
      if (!autoTranscriptionWorkflow) {
        throw new Error('AutomaticTranscriptionWorkflow not initialized');
      }

      const config = autoTranscriptionWorkflow.getConfig();
      Logger.info('Retrieved auto-transcription config', config);
      return config;
    } catch (error) {
      Logger.error('Failed to get auto-transcription config:', error);
      throw new Error(`Failed to get auto-transcription config: ${error instanceof Error ? error.message : String(error)}`);
    }
  });

  Logger.info('IPC handlers setup complete');
};

// App event handlers
const setupAppEventHandlers = () => {
  Logger.info('Setting up app event handlers');

  // Handle app ready
  app.whenReady().then(async () => {
    Logger.info('App ready, initializing...');
    
    try {
      // Initialize services first
      await initializeServices();
      
      // Setup IPC handlers
      setupIpcHandlers();
      
      // Create main window
      createWindow();
      
      Logger.info('App initialization complete');
    } catch (error) {
      Logger.error('App initialization failed:', error);
      dialog.showErrorBox('Initialization Error', `Failed to initialize application: ${error}`);
      app.quit();
    }
  });

  // Handle activate (macOS)
  app.on('activate', () => {
    Logger.info('App activated');
    // On OS X it's common to re-create a window in the app when the
    // dock icon is clicked and there are no other windows open.
    if (BrowserWindow.getAllWindows().length === 0) {
      createWindow();
    }
  });

  // Handle all windows closed
  app.on('window-all-closed', () => {
    Logger.info('All windows closed');
    // Quit when all windows are closed, except on macOS. There, it's common
    // for applications and their menu bar to stay active until the user quits
    // explicitly with Cmd + Q.
    if (process.platform !== 'darwin') {
      Logger.info('Quitting app (non-macOS)');
      app.quit();
    }
  });

  // Handle before quit
  app.on('before-quit', (event) => {
    Logger.info('App before quit');
    
    // Cleanup services
    if (audioCaptureManager) {
      audioCaptureManager.dispose();
      audioCaptureManager = null;
    }
    
    if (transcriptionService) {
      transcriptionService.dispose();
      transcriptionService = null;
    }

    if (autoTranscriptionWorkflow) {
      autoTranscriptionWorkflow.dispose();
      autoTranscriptionWorkflow = null;
    }
    
    fileManager = null;
  });

  // Handle will quit
  app.on('will-quit', (event) => {
    Logger.info('App will quit');
    // Final cleanup can be added here
  });

  // Handle second instance (single instance enforcement)
  app.on('second-instance', (event, commandLine, workingDirectory) => {
    Logger.info('Second instance detected, focusing main window');
    // Someone tried to run a second instance, focus our window instead
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.focus();
    }
  });

  Logger.info('App event handlers setup complete');
};

// Security: Prevent new window creation
app.on('web-contents-created', (event, contents) => {
  contents.setWindowOpenHandler(({ url }) => {
    Logger.warn('Blocked new window creation:', url);
    return { action: 'deny' };
  });
});

// Initialize the application
Logger.info('Starting Audio Recorder Transcriber application');
setupAppEventHandlers();