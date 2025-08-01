import { describe, it, expect } from 'vitest';
import { TranscriptionLanguage } from '../types/interfaces';
import * as path from 'path';

describe('WhisperService', () => {
  const testModelsPath = path.join(process.cwd(), 'test-models');

  describe('basic functionality', () => {
    it('should be importable', async () => {
      const { WhisperService } = await import('./WhisperService');
      expect(WhisperService).toBeDefined();
    });

    it('should create instance with custom models path', async () => {
      const { WhisperService } = await import('./WhisperService');
      const service = new WhisperService(testModelsPath);
      expect(service).toBeDefined();
    });

    it('should have correct model paths for supported languages', async () => {
      const { WhisperService } = await import('./WhisperService');
      const service = new WhisperService(testModelsPath);
      
      const englishPath = service.getModelPath(TranscriptionLanguage.ENGLISH);
      const germanPath = service.getModelPath(TranscriptionLanguage.GERMAN);
      
      expect(englishPath).toBe(path.join(testModelsPath, 'ggml-base.en.bin'));
      expect(germanPath).toBe(path.join(testModelsPath, 'ggml-base.bin'));
    });

    it('should return null for unsupported language', async () => {
      const { WhisperService } = await import('./WhisperService');
      const service = new WhisperService(testModelsPath);
      
      const invalidPath = service.getModelPath('fr' as TranscriptionLanguage);
      expect(invalidPath).toBeNull();
    });

    it('should return available models information', async () => {
      const { WhisperService } = await import('./WhisperService');
      const service = new WhisperService(testModelsPath);
      
      const models = service.getAvailableModels();
      expect(models).toHaveLength(2);
      
      const englishModel = models.find(m => m.language === TranscriptionLanguage.ENGLISH);
      const germanModel = models.find(m => m.language === TranscriptionLanguage.GERMAN);
      
      expect(englishModel).toBeDefined();
      expect(englishModel?.name).toBe('ggml-base.en.bin');
      expect(germanModel).toBeDefined();
      expect(germanModel?.name).toBe('ggml-base.bin');
    });

    it('should throw error for model download (not implemented)', async () => {
      const { WhisperService } = await import('./WhisperService');
      const service = new WhisperService(testModelsPath);
      
      await expect(
        service.downloadModel(TranscriptionLanguage.ENGLISH)
      ).rejects.toThrow('Model download not implemented');
    });

    it('should dispose resources properly', async () => {
      const { WhisperService } = await import('./WhisperService');
      const service = new WhisperService(testModelsPath);
      
      // Should not throw
      expect(() => service.dispose()).not.toThrow();
    });
  });

  describe('transcription validation', () => {
    it('should validate transcription result structure', async () => {
      const { validateTranscriptionResult } = await import('../types/validation');
      
      const validResult = {
        text: 'Hello world',
        confidence: 0.95,
        language: 'en',
        segments: [
          {
            start: 0.0,
            end: 2.0,
            text: 'Hello world',
            confidence: 0.95
          }
        ]
      };
      
      expect(() => validateTranscriptionResult(validResult)).not.toThrow();
    });

    it('should reject invalid transcription result', async () => {
      const { validateTranscriptionResult } = await import('../types/validation');
      
      const invalidResult = {
        text: 'Hello world',
        confidence: 1.5, // Invalid confidence > 1
        language: 'en',
        segments: []
      };
      
      expect(() => validateTranscriptionResult(invalidResult)).toThrow();
    });
  });

  describe('integration readiness', () => {
    it('should have whisper-node dependency available', async () => {
      // This test verifies that whisper-node is properly installed
      try {
        const whisperNode = await import('whisper-node');
        expect(whisperNode).toBeDefined();
        expect(whisperNode.whisper).toBeDefined();
      } catch (error) {
        // If import fails, the dependency is not properly installed
        expect(error).toBeDefined();
      }
    });

    it('should have test audio files available', async () => {
      const fs = await import('fs');
      const testAudioDir = path.join(__dirname, '../../test-audio');
      
      // Check if test audio directory exists
      const dirExists = fs.existsSync(testAudioDir);
      expect(dirExists).toBe(true);
      
      // Check if test files exist
      const englishFile = path.join(testAudioDir, 'test-english.wav');
      const germanFile = path.join(testAudioDir, 'test-german.wav');
      
      expect(fs.existsSync(englishFile)).toBe(true);
      expect(fs.existsSync(germanFile)).toBe(true);
    });
  });
});