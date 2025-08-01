import { TranscriptionResult, TranscriptionSegment, TranscriptionLanguage } from '../types/interfaces';
import { validateTranscriptionResult } from '../types/validation';
import * as path from 'path';
import * as fs from 'fs';
import { promisify } from 'util';

const fsAccess = promisify(fs.access);

// Whisper.cpp model configuration
interface WhisperModel {
  name: string;
  language: TranscriptionLanguage;
  modelPath: string;
  downloadUrl: string;
}

// Whisper transcription options
interface WhisperOptions {
  language: TranscriptionLanguage;
  model?: string;
  temperature?: number;
  maxTokens?: number;
  wordTimestamps?: boolean;
}

// Whisper result from the library
interface WhisperLibResult {
  text: string;
  segments?: Array<{
    start: number;
    end: number;
    text: string;
    confidence?: number;
  }>;
}

export class WhisperService {
  private whisper: any = null;
  private models: Map<TranscriptionLanguage, WhisperModel> = new Map();
  private modelsPath: string;
  private isInitialized = false;

  constructor(modelsPath?: string) {
    this.modelsPath = modelsPath || path.join(process.cwd(), 'models');
    this.initializeModels();
  }

  private initializeModels(): void {
    // Define available models
    const models: WhisperModel[] = [
      {
        name: 'ggml-base.en.bin',
        language: TranscriptionLanguage.ENGLISH,
        modelPath: path.join(this.modelsPath, 'ggml-base.en.bin'),
        downloadUrl: 'https://huggingface.co/ggerganov/whisper.cpp/resolve/main/ggml-base.en.bin'
      },
      {
        name: 'ggml-base.bin',
        language: TranscriptionLanguage.GERMAN,
        modelPath: path.join(this.modelsPath, 'ggml-base.bin'),
        downloadUrl: 'https://huggingface.co/ggerganov/whisper.cpp/resolve/main/ggml-base.bin'
      }
    ];

    models.forEach(model => {
      this.models.set(model.language, model);
    });
  }

  /**
   * Initialize the Whisper service and load required models
   */
  async initialize(): Promise<void> {
    if (this.isInitialized) {
      return;
    }

    // For now, skip whisper initialization to allow the app to start
    console.warn('WhisperService: Skipping whisper-node initialization to allow app startup');
    console.warn('Transcription functionality will be unavailable until whisper-node is properly configured');
    
    this.isInitialized = false;
    this.whisper = null;
    
    // Still emit success to allow the app to continue
    return;
  }

  /**
   * Check if required models exist and download them if necessary
   */
  private async ensureModelsExist(): Promise<void> {
    for (const model of this.models.values()) {
      try {
        await fsAccess(model.modelPath, fs.constants.F_OK);
        console.log(`Model ${model.name} already exists`);
      } catch {
        console.log(`Model ${model.name} not found, will need to be downloaded manually`);
        // Note: In a real implementation, you might want to download automatically
        // For now, we'll just log that the model needs to be downloaded
      }
    }
  }

  /**
   * Transcribe audio file to text
   */
  async transcribe(
    audioFilePath: string, 
    options: WhisperOptions
  ): Promise<TranscriptionResult> {
    if (!this.isInitialized || !this.whisper) {
      await this.initialize();
    }

    if (!this.whisper) {
      throw new Error('Whisper service not initialized');
    }

    const model = this.models.get(options.language);
    if (!model) {
      throw new Error(`Model for language ${options.language} not found`);
    }

    // Check if model file exists
    try {
      await fsAccess(model.modelPath, fs.constants.F_OK);
    } catch {
      throw new Error(`Model file not found: ${model.modelPath}. Please download the model first.`);
    }

    // Check if audio file exists
    try {
      await fsAccess(audioFilePath, fs.constants.F_OK);
    } catch {
      throw new Error(`Audio file not found: ${audioFilePath}`);
    }

    try {
      const startTime = Date.now();

      // Configure whisper options
      const whisperConfig = {
        modelPath: model.modelPath,
        whisperOptions: {
          language: options.language,
          word_timestamps: options.wordTimestamps ?? true,
          temperature: options.temperature ?? 0.0,
          max_tokens: options.maxTokens ?? 0,
        }
      };

      // Perform transcription
      const result: WhisperLibResult = await this.whisper(audioFilePath, whisperConfig);
      
      const processingTime = Date.now() - startTime;

      // Convert whisper result to our format
      const segments: TranscriptionSegment[] = result.segments?.map(segment => ({
        start: segment.start,
        end: segment.end,
        text: segment.text.trim(),
        confidence: segment.confidence ?? 0.8 // Default confidence if not provided
      })) ?? [];

      // Calculate overall confidence as average of segment confidences
      const overallConfidence = segments.length > 0 
        ? segments.reduce((sum, seg) => sum + seg.confidence, 0) / segments.length
        : 0.8;

      const transcriptionResult: TranscriptionResult = {
        text: result.text.trim(),
        confidence: overallConfidence,
        language: options.language,
        segments
      };

      // Validate the result before returning
      return validateTranscriptionResult(transcriptionResult);

    } catch (error) {
      throw new Error(`Transcription failed: ${error.message}`);
    }
  }

  /**
   * Check if a model is available for the specified language
   */
  isModelAvailable(language: TranscriptionLanguage): boolean {
    const model = this.models.get(language);
    if (!model) {
      return false;
    }

    try {
      fs.accessSync(model.modelPath, fs.constants.F_OK);
      return true;
    } catch {
      return false;
    }
  }

  /**
   * Get the path to the model for a specific language
   */
  getModelPath(language: TranscriptionLanguage): string | null {
    const model = this.models.get(language);
    return model ? model.modelPath : null;
  }

  /**
   * Get information about available models
   */
  getAvailableModels(): Array<{ language: TranscriptionLanguage; name: string; available: boolean }> {
    return Array.from(this.models.entries()).map(([language, model]) => ({
      language,
      name: model.name,
      available: this.isModelAvailable(language)
    }));
  }

  /**
   * Download a model (placeholder - in real implementation would download from URL)
   */
  async downloadModel(language: TranscriptionLanguage): Promise<void> {
    const model = this.models.get(language);
    if (!model) {
      throw new Error(`Model for language ${language} not configured`);
    }

    // This is a placeholder - in a real implementation, you would:
    // 1. Download the model from model.downloadUrl
    // 2. Save it to model.modelPath
    // 3. Verify the download
    
    throw new Error(`Model download not implemented. Please manually download ${model.name} from ${model.downloadUrl} and place it in ${this.modelsPath}`);
  }

  /**
   * Check if the service is available
   */
  isAvailable(): boolean {
    return this.isInitialized && this.whisper !== null;
  }

  /**
   * Clean up resources
   */
  dispose(): void {
    this.whisper = null;
    this.isInitialized = false;
  }
}

// Export a singleton instance
export const whisperService = new WhisperService();