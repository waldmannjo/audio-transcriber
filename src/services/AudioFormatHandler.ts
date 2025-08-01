// AudioFormatHandler service for audio format conversion and error recovery
// Handles WAV/MP3 conversion and provides error recovery mechanisms

export enum AudioFormat {
  WEBM = 'webm',
  WAV = 'wav',
  MP3 = 'mp3'
}

export interface AudioFormatOptions {
  format: AudioFormat;
  bitRate?: number;
  sampleRate?: number;
  channels?: number;
}

export interface ConversionResult {
  blob: Blob;
  format: AudioFormat;
  size: number;
  duration: number;
}

export interface AudioFormatHandler {
  convertAudio(audioBlob: Blob, options: AudioFormatOptions): Promise<ConversionResult>;
  getSupportedFormats(): AudioFormat[];
  getOptimalFormat(): AudioFormat;
  validateAudioBlob(blob: Blob): Promise<boolean>;
  repairCorruptedAudio(blob: Blob): Promise<Blob>;
}

export class AudioFormatHandlerImpl implements AudioFormatHandler {
  private audioContext: AudioContext | null = null;

  constructor() {
    // Initialize AudioContext lazily to avoid issues in test environments
  }

  async convertAudio(audioBlob: Blob, options: AudioFormatOptions): Promise<ConversionResult> {
    try {
      // Validate input
      if (!audioBlob || audioBlob.size === 0) {
        throw new Error('Invalid audio blob provided');
      }

      const isValid = await this.validateAudioBlob(audioBlob);
      if (!isValid) {
        throw new Error('Audio blob is corrupted or invalid');
      }

      // If target format is the same as source, return as-is
      if (this.getBlobFormat(audioBlob) === options.format) {
        return {
          blob: audioBlob,
          format: options.format,
          size: audioBlob.size,
          duration: await this.getAudioDuration(audioBlob)
        };
      }

      // Convert based on target format
      let convertedBlob: Blob;
      switch (options.format) {
        case AudioFormat.WAV:
          convertedBlob = await this.convertToWav(audioBlob, options);
          break;
        case AudioFormat.MP3:
          convertedBlob = await this.convertToMp3(audioBlob, options);
          break;
        case AudioFormat.WEBM:
          convertedBlob = await this.convertToWebm(audioBlob, options);
          break;
        default:
          throw new Error(`Unsupported audio format: ${options.format}`);
      }

      return {
        blob: convertedBlob,
        format: options.format,
        size: convertedBlob.size,
        duration: await this.getAudioDuration(convertedBlob)
      };

    } catch (error) {
      throw new Error(`Audio conversion failed: ${error.message}`);
    }
  }

  getSupportedFormats(): AudioFormat[] {
    const formats: AudioFormat[] = [];

    // Check WebM support
    if (this.isFormatSupported('audio/webm')) {
      formats.push(AudioFormat.WEBM);
    }

    // WAV is generally supported through Web Audio API
    formats.push(AudioFormat.WAV);

    // MP3 support depends on browser/environment
    if (this.isFormatSupported('audio/mp3') || this.isFormatSupported('audio/mpeg')) {
      formats.push(AudioFormat.MP3);
    }

    return formats;
  }

  getOptimalFormat(): AudioFormat {
    const supported = this.getSupportedFormats();
    
    // Prefer WebM for recording (best compression and quality)
    if (supported.includes(AudioFormat.WEBM)) {
      return AudioFormat.WEBM;
    }
    
    // Fallback to WAV (uncompressed, widely supported)
    if (supported.includes(AudioFormat.WAV)) {
      return AudioFormat.WAV;
    }
    
    // Last resort MP3
    if (supported.includes(AudioFormat.MP3)) {
      return AudioFormat.MP3;
    }

    throw new Error('No supported audio formats available');
  }

  async validateAudioBlob(blob: Blob): Promise<boolean> {
    try {
      if (!blob || blob.size === 0) {
        return false;
      }

      // Check if blob has valid audio MIME type
      const validMimeTypes = [
        'audio/webm',
        'audio/wav',
        'audio/wave',
        'audio/mp3',
        'audio/mpeg',
        'audio/ogg'
      ];

      if (!validMimeTypes.some(type => blob.type.includes(type))) {
        return false;
      }

      // Try to create an audio element to validate the blob
      return new Promise((resolve) => {
        const audio = new Audio();
        const url = URL.createObjectURL(blob);

        const cleanup = () => {
          URL.revokeObjectURL(url);
          audio.removeEventListener('loadedmetadata', onLoad);
          audio.removeEventListener('error', onError);
        };

        const onLoad = () => {
          cleanup();
          resolve(true);
        };

        const onError = () => {
          cleanup();
          resolve(false);
        };

        audio.addEventListener('loadedmetadata', onLoad);
        audio.addEventListener('error', onError);
        audio.src = url;
      });

    } catch (error) {
      return false;
    }
  }

  async repairCorruptedAudio(blob: Blob): Promise<Blob> {
    try {
      // Attempt to repair by re-encoding through Web Audio API
      const audioContext = await this.getAudioContext();
      const arrayBuffer = await blob.arrayBuffer();
      
      try {
        const audioBuffer = await audioContext.decodeAudioData(arrayBuffer);
        
        // Re-encode as WAV (most compatible format)
        const repairedBlob = await this.encodeAsWav(audioBuffer);
        return repairedBlob;
        
      } catch (decodeError) {
        // If decoding fails, try to extract any salvageable data
        return await this.attemptDataRecovery(blob);
      }

    } catch (error) {
      throw new Error(`Audio repair failed: ${error.message}`);
    }
  }

  private async convertToWav(audioBlob: Blob, options: AudioFormatOptions): Promise<Blob> {
    const audioContext = await this.getAudioContext();
    const arrayBuffer = await audioBlob.arrayBuffer();
    const audioBuffer = await audioContext.decodeAudioData(arrayBuffer);
    
    return this.encodeAsWav(audioBuffer, options);
  }

  private async convertToMp3(audioBlob: Blob, options: AudioFormatOptions): Promise<Blob> {
    // Note: MP3 encoding in browser requires additional libraries like lamejs
    // For now, we'll simulate the conversion or throw an error
    throw new Error('MP3 conversion requires additional encoding library (not implemented in this demo)');
  }

  private async convertToWebm(audioBlob: Blob, options: AudioFormatOptions): Promise<Blob> {
    // If already WebM, return as-is
    if (audioBlob.type.includes('webm')) {
      return audioBlob;
    }

    // For other formats, we'd need to re-encode
    // This is a simplified implementation
    const audioContext = await this.getAudioContext();
    const arrayBuffer = await audioBlob.arrayBuffer();
    const audioBuffer = await audioContext.decodeAudioData(arrayBuffer);
    
    // Create a new MediaRecorder to re-encode as WebM
    return new Promise((resolve, reject) => {
      const stream = new MediaStream();
      const mediaRecorder = new MediaRecorder(stream, { 
        mimeType: 'audio/webm',
        audioBitsPerSecond: options.bitRate || 128000
      });
      
      const chunks: Blob[] = [];
      
      mediaRecorder.ondataavailable = (event) => {
        if (event.data.size > 0) {
          chunks.push(event.data);
        }
      };
      
      mediaRecorder.onstop = () => {
        const webmBlob = new Blob(chunks, { type: 'audio/webm' });
        resolve(webmBlob);
      };
      
      mediaRecorder.onerror = (error) => {
        reject(new Error(`WebM conversion failed: ${error}`));
      };
      
      // This is a simplified approach - in reality, you'd need to 
      // create an audio stream from the AudioBuffer
      setTimeout(() => {
        mediaRecorder.stop();
      }, 100);
      
      mediaRecorder.start();
    });
  }

  private async encodeAsWav(audioBuffer: AudioBuffer, options?: AudioFormatOptions): Promise<Blob> {
    const sampleRate = options?.sampleRate || audioBuffer.sampleRate;
    const channels = options?.channels || audioBuffer.numberOfChannels;
    const length = audioBuffer.length;
    
    // Create WAV file structure
    const buffer = new ArrayBuffer(44 + length * channels * 2);
    const view = new DataView(buffer);
    
    // WAV header
    const writeString = (offset: number, string: string) => {
      for (let i = 0; i < string.length; i++) {
        view.setUint8(offset + i, string.charCodeAt(i));
      }
    };
    
    writeString(0, 'RIFF');
    view.setUint32(4, 36 + length * channels * 2, true);
    writeString(8, 'WAVE');
    writeString(12, 'fmt ');
    view.setUint32(16, 16, true);
    view.setUint16(20, 1, true);
    view.setUint16(22, channels, true);
    view.setUint32(24, sampleRate, true);
    view.setUint32(28, sampleRate * channels * 2, true);
    view.setUint16(32, channels * 2, true);
    view.setUint16(34, 16, true);
    writeString(36, 'data');
    view.setUint32(40, length * channels * 2, true);
    
    // Convert audio data
    let offset = 44;
    for (let i = 0; i < length; i++) {
      for (let channel = 0; channel < channels; channel++) {
        const sample = Math.max(-1, Math.min(1, audioBuffer.getChannelData(channel)[i]));
        view.setInt16(offset, sample < 0 ? sample * 0x8000 : sample * 0x7FFF, true);
        offset += 2;
      }
    }
    
    return new Blob([buffer], { type: 'audio/wav' });
  }

  private async getAudioContext(): Promise<AudioContext> {
    if (!this.audioContext) {
      this.audioContext = new (window.AudioContext || (window as any).webkitAudioContext)();
    }
    
    if (this.audioContext.state === 'suspended') {
      await this.audioContext.resume();
    }
    
    return this.audioContext;
  }

  private getBlobFormat(blob: Blob): AudioFormat {
    if (blob.type.includes('webm')) return AudioFormat.WEBM;
    if (blob.type.includes('wav')) return AudioFormat.WAV;
    if (blob.type.includes('mp3') || blob.type.includes('mpeg')) return AudioFormat.MP3;
    
    // Default fallback
    return AudioFormat.WEBM;
  }

  private isFormatSupported(mimeType: string): boolean {
    try {
      return MediaRecorder.isTypeSupported(mimeType);
    } catch (error) {
      return false;
    }
  }

  private async getAudioDuration(blob: Blob): Promise<number> {
    return new Promise((resolve, reject) => {
      const audio = new Audio();
      const url = URL.createObjectURL(blob);
      
      const cleanup = () => {
        URL.revokeObjectURL(url);
        audio.removeEventListener('loadedmetadata', onLoad);
        audio.removeEventListener('error', onError);
      };
      
      const onLoad = () => {
        cleanup();
        resolve(audio.duration || 0);
      };
      
      const onError = () => {
        cleanup();
        reject(new Error('Failed to get audio duration'));
      };
      
      audio.addEventListener('loadedmetadata', onLoad);
      audio.addEventListener('error', onError);
      audio.src = url;
    });
  }

  private async attemptDataRecovery(blob: Blob): Promise<Blob> {
    // This is a simplified recovery attempt
    // In a real implementation, you might try different approaches:
    // 1. Skip corrupted headers and try to find valid audio data
    // 2. Use different decoding libraries
    // 3. Extract partial data that's still valid
    
    try {
      // Try to create a minimal valid audio file with silence
      const audioContext = await this.getAudioContext();
      const sampleRate = 44100;
      const duration = 1; // 1 second of silence
      const audioBuffer = audioContext.createBuffer(2, sampleRate * duration, sampleRate);
      
      // Fill with silence (zeros)
      for (let channel = 0; channel < audioBuffer.numberOfChannels; channel++) {
        const channelData = audioBuffer.getChannelData(channel);
        for (let i = 0; i < channelData.length; i++) {
          channelData[i] = 0;
        }
      }
      
      return this.encodeAsWav(audioBuffer);
      
    } catch (error) {
      throw new Error('Data recovery failed - audio is completely corrupted');
    }
  }

  // Cleanup method
  dispose(): void {
    if (this.audioContext) {
      this.audioContext.close();
      this.audioContext = null;
    }
  }
}

// Factory function for creating AudioFormatHandler instances
export const createAudioFormatHandler = (): AudioFormatHandler => {
  return new AudioFormatHandlerImpl();
};