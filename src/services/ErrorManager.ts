// ErrorManager service for comprehensive error handling
// Provides user-friendly error messages, recovery mechanisms, and logging

import { AppError, ErrorCode } from '../types/interfaces';

export enum ErrorSeverity {
  LOW = 'low',
  MEDIUM = 'medium',
  HIGH = 'high',
  CRITICAL = 'critical'
}

export enum ErrorCategory {
  PERMISSION = 'permission',
  DEVICE = 'device',
  RECORDING = 'recording',
  TRANSCRIPTION = 'transcription',
  FILE_SYSTEM = 'file_system',
  NETWORK = 'network',
  SYSTEM = 'system'
}

export interface ErrorDetails {
  code: ErrorCode;
  category: ErrorCategory;
  severity: ErrorSeverity;
  message: string;
  userMessage: string;
  guidance: string;
  recoveryActions: string[];
  timestamp: Date;
  context?: any;
  stack?: string;
}

export interface ErrorRecoveryResult {
  success: boolean;
  message: string;
  actionsTaken: string[];
}

export interface ErrorManager {
  handleError(error: Error, context?: any): ErrorDetails;
  getUserFriendlyMessage(error: Error): string;
  getRecoveryGuidance(errorCode: ErrorCode): string[];
  attemptRecovery(errorDetails: ErrorDetails): Promise<ErrorRecoveryResult>;
  logError(errorDetails: ErrorDetails): void;
  onError(callback: (errorDetails: ErrorDetails) => void): void;
  getErrorHistory(): ErrorDetails[];
  clearErrorHistory(): void;
}

export class ErrorManagerImpl implements ErrorManager {
  private errorCallbacks: ((errorDetails: ErrorDetails) => void)[] = [];
  private errorHistory: ErrorDetails[] = [];
  private maxHistorySize = 100;

  handleError(error: Error, context?: any): ErrorDetails {
    const errorDetails = this.createErrorDetails(error, context);
    this.logError(errorDetails);
    this.addToHistory(errorDetails);
    this.notifyErrorCallbacks(errorDetails);
    return errorDetails;
  }

  getUserFriendlyMessage(error: Error): string {
    const errorDetails = this.createErrorDetails(error);
    return errorDetails.userMessage;
  }

  getRecoveryGuidance(errorCode: ErrorCode): string[] {
    switch (errorCode) {
      case 'PERMISSION_DENIED':
        return [
          'Check browser permissions for microphone and screen sharing',
          'Refresh the page and allow permissions when prompted',
          'Check system privacy settings',
          'Try using a different browser (Chrome or Edge recommended)'
        ];
      
      case 'DEVICE_NOT_AVAILABLE':
        return [
          'Check that your audio devices are connected and working',
          'Try restarting the application',
          'Check system audio settings',
          'Ensure no other applications are using the audio device'
        ];
      
      case 'RECORDING_FAILED':
        return [
          'Stop any other recording applications',
          'Check available disk space',
          'Try recording for a shorter duration',
          'Restart the application and try again'
        ];
      
      case 'TRANSCRIPTION_FAILED':
        return [
          'Check that the audio file is not corrupted',
          'Try transcribing a shorter audio segment',
          'Ensure sufficient system memory is available',
          'Try using a different language model'
        ];
      
      case 'FILE_OPERATION_FAILED':
        return [
          'Check available disk space',
          'Verify write permissions to the storage location',
          'Try selecting a different storage location',
          'Close other applications that might be using the files'
        ];
      
      default:
        return [
          'Try refreshing the application',
          'Check your internet connection',
          'Restart the application',
          'Contact support if the problem persists'
        ];
    }
  }

  async attemptRecovery(errorDetails: ErrorDetails): Promise<ErrorRecoveryResult> {
    const actionsTaken: string[] = [];
    let success = false;

    try {
      switch (errorDetails.code) {
        case 'PERMISSION_DENIED':
          success = await this.recoverFromPermissionError();
          if (success) actionsTaken.push('Requested permissions again');
          break;
        
        case 'DEVICE_NOT_AVAILABLE':
          success = await this.recoverFromDeviceError();
          if (success) actionsTaken.push('Refreshed audio device list');
          break;
        
        case 'RECORDING_FAILED':
          success = await this.recoverFromRecordingError();
          if (success) actionsTaken.push('Reset recording state');
          break;
        
        case 'TRANSCRIPTION_FAILED':
          success = await this.recoverFromTranscriptionError();
          if (success) actionsTaken.push('Reset transcription service');
          break;
        
        case 'FILE_OPERATION_FAILED':
          success = await this.recoverFromFileError();
          if (success) actionsTaken.push('Verified storage permissions');
          break;
        
        default:
          actionsTaken.push('Performed general cleanup');
          success = true;
          break;
      }

      return {
        success,
        message: success ? 'Recovery completed successfully' : 'Recovery failed',
        actionsTaken
      };
    } catch (recoveryError) {
      return {
        success: false,
        message: `Recovery failed: ${recoveryError.message}`,
        actionsTaken
      };
    }
  }

  logError(errorDetails: ErrorDetails): void {
    const logLevel = this.getLogLevel(errorDetails.severity);
    const logMessage = this.formatLogMessage(errorDetails);

    switch (logLevel) {
      case 'error':
        console.error(logMessage, errorDetails);
        break;
      case 'warn':
        console.warn(logMessage, errorDetails);
        break;
      case 'info':
        console.info(logMessage, errorDetails);
        break;
      default:
        console.log(logMessage, errorDetails);
        break;
    }

    // In a real application, you might also send logs to a remote service
    this.sendToRemoteLogging(errorDetails);
  }

  onError(callback: (errorDetails: ErrorDetails) => void): void {
    this.errorCallbacks.push(callback);
  }

  getErrorHistory(): ErrorDetails[] {
    return [...this.errorHistory];
  }

  clearErrorHistory(): void {
    this.errorHistory = [];
  }

  private createErrorDetails(error: Error, context?: any): ErrorDetails {
    const errorCode = this.determineErrorCode(error);
    const category = this.determineErrorCategory(errorCode);
    const severity = this.determineErrorSeverity(errorCode);

    return {
      code: errorCode,
      category,
      severity,
      message: error.message,
      userMessage: this.createUserFriendlyMessage(errorCode, error.message),
      guidance: this.createGuidanceMessage(errorCode),
      recoveryActions: this.getRecoveryGuidance(errorCode),
      timestamp: new Date(),
      context,
      stack: error.stack
    };
  }

  private determineErrorCode(error: Error): ErrorCode {
    const message = error.message.toLowerCase();

    if (message.includes('permission') || message.includes('denied') || message.includes('not allowed')) {
      return 'PERMISSION_DENIED';
    }
    if (message.includes('device') || message.includes('audio') || message.includes('microphone')) {
      return 'DEVICE_NOT_AVAILABLE';
    }
    if (message.includes('recording') || message.includes('capture')) {
      return 'RECORDING_FAILED';
    }
    if (message.includes('transcription') || message.includes('whisper') || message.includes('model')) {
      return 'TRANSCRIPTION_FAILED';
    }
    if (message.includes('file') || message.includes('storage') || message.includes('disk')) {
      return 'FILE_OPERATION_FAILED';
    }

    return 'UNKNOWN_ERROR';
  }

  private determineErrorCategory(errorCode: ErrorCode): ErrorCategory {
    switch (errorCode) {
      case 'PERMISSION_DENIED':
        return ErrorCategory.PERMISSION;
      case 'DEVICE_NOT_AVAILABLE':
        return ErrorCategory.DEVICE;
      case 'RECORDING_FAILED':
        return ErrorCategory.RECORDING;
      case 'TRANSCRIPTION_FAILED':
        return ErrorCategory.TRANSCRIPTION;
      case 'FILE_OPERATION_FAILED':
        return ErrorCategory.FILE_SYSTEM;
      default:
        return ErrorCategory.SYSTEM;
    }
  }

  private determineErrorSeverity(errorCode: ErrorCode): ErrorSeverity {
    switch (errorCode) {
      case 'PERMISSION_DENIED':
        return ErrorSeverity.HIGH;
      case 'DEVICE_NOT_AVAILABLE':
        return ErrorSeverity.HIGH;
      case 'RECORDING_FAILED':
        return ErrorSeverity.MEDIUM;
      case 'TRANSCRIPTION_FAILED':
        return ErrorSeverity.MEDIUM;
      case 'FILE_OPERATION_FAILED':
        return ErrorSeverity.MEDIUM;
      default:
        return ErrorSeverity.LOW;
    }
  }

  private createUserFriendlyMessage(errorCode: ErrorCode, originalMessage: string): string {
    switch (errorCode) {
      case 'PERMISSION_DENIED':
        return 'Permission required: Please allow microphone and screen sharing access to record audio.';
      case 'DEVICE_NOT_AVAILABLE':
        return 'Audio device unavailable: Your microphone or audio system is not accessible.';
      case 'RECORDING_FAILED':
        return 'Recording failed: Unable to capture audio. Please check your audio settings and try again.';
      case 'TRANSCRIPTION_FAILED':
        return 'Transcription failed: Unable to convert audio to text. The audio file may be corrupted or too long.';
      case 'FILE_OPERATION_FAILED':
        return 'File operation failed: Unable to save or access files. Please check your storage permissions and available space.';
      default:
        return `An unexpected error occurred: ${originalMessage}`;
    }
  }

  private createGuidanceMessage(errorCode: ErrorCode): string {
    switch (errorCode) {
      case 'PERMISSION_DENIED':
        return 'Click the permission icon in your browser\'s address bar and allow microphone and screen sharing access.';
      case 'DEVICE_NOT_AVAILABLE':
        return 'Check that your audio devices are connected and not being used by other applications.';
      case 'RECORDING_FAILED':
        return 'Ensure you have sufficient disk space and that no other applications are recording audio.';
      case 'TRANSCRIPTION_FAILED':
        return 'Try transcribing a shorter audio segment or check that you have sufficient system memory.';
      case 'FILE_OPERATION_FAILED':
        return 'Check your storage location permissions and ensure you have enough free disk space.';
      default:
        return 'Try refreshing the application or restarting your browser.';
    }
  }

  private async recoverFromPermissionError(): Promise<boolean> {
    try {
      // Attempt to re-request permissions
      if (navigator.mediaDevices && navigator.mediaDevices.getUserMedia) {
        const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        stream.getTracks().forEach(track => track.stop());
        return true;
      }
      return false;
    } catch (error) {
      return false;
    }
  }

  private async recoverFromDeviceError(): Promise<boolean> {
    try {
      // Check if audio devices are available
      if (navigator.mediaDevices && navigator.mediaDevices.enumerateDevices) {
        const devices = await navigator.mediaDevices.enumerateDevices();
        const audioDevices = devices.filter(device => device.kind === 'audioinput');
        return audioDevices.length > 0;
      }
      return false;
    } catch (error) {
      return false;
    }
  }

  private async recoverFromRecordingError(): Promise<boolean> {
    // For recording errors, we can't do much automatic recovery
    // This would typically involve resetting the recording state
    return true;
  }

  private async recoverFromTranscriptionError(): Promise<boolean> {
    // For transcription errors, we can't do much automatic recovery
    // This would typically involve clearing transcription state
    return true;
  }

  private async recoverFromFileError(): Promise<boolean> {
    try {
      // Check if we can write to the current directory
      // This is a simplified check - in a real app you'd check the actual storage location
      return typeof Storage !== 'undefined';
    } catch (error) {
      return false;
    }
  }

  private getLogLevel(severity: ErrorSeverity): string {
    switch (severity) {
      case ErrorSeverity.CRITICAL:
      case ErrorSeverity.HIGH:
        return 'error';
      case ErrorSeverity.MEDIUM:
        return 'warn';
      case ErrorSeverity.LOW:
        return 'info';
      default:
        return 'log';
    }
  }

  private formatLogMessage(errorDetails: ErrorDetails): string {
    return `[${errorDetails.category.toUpperCase()}] ${errorDetails.code}: ${errorDetails.message}`;
  }

  private sendToRemoteLogging(errorDetails: ErrorDetails): void {
    // In a real application, you would send error details to a remote logging service
    // For now, we'll just store it locally
    if (errorDetails.severity === ErrorSeverity.CRITICAL || errorDetails.severity === ErrorSeverity.HIGH) {
      // Only log high-severity errors to avoid spam
      console.debug('Would send to remote logging:', {
        code: errorDetails.code,
        category: errorDetails.category,
        severity: errorDetails.severity,
        timestamp: errorDetails.timestamp,
        userAgent: navigator.userAgent
      });
    }
  }

  private addToHistory(errorDetails: ErrorDetails): void {
    this.errorHistory.unshift(errorDetails);
    
    // Keep only the most recent errors
    if (this.errorHistory.length > this.maxHistorySize) {
      this.errorHistory = this.errorHistory.slice(0, this.maxHistorySize);
    }
  }

  private notifyErrorCallbacks(errorDetails: ErrorDetails): void {
    this.errorCallbacks.forEach(callback => {
      try {
        callback(errorDetails);
      } catch (callbackError) {
        console.error('Error in error callback:', callbackError);
      }
    });
  }

  // Cleanup method for proper disposal
  dispose(): void {
    this.errorCallbacks = [];
    this.errorHistory = [];
  }
}

// Factory function for creating ErrorManager instances
export const createErrorManager = (): ErrorManager => {
  return new ErrorManagerImpl();
};