import { describe, it, expect } from 'vitest';
import { FileManager } from './FileManager';

describe('FileManager', () => {
    it('should create FileManager instance', () => {
        const fileManager = new FileManager('/test/recordings');
        expect(fileManager).toBeInstanceOf(FileManager);
    });

    it('should get recordings directory', () => {
        const testDir = '/test/recordings';
        const fileManager = new FileManager(testDir);
        expect(fileManager.getRecordingsDirectory()).toBe(testDir);
    });

    it('should set recordings directory', () => {
        const fileManager = new FileManager('/test/recordings');
        const newDir = '/new/recordings';
        fileManager.setRecordingsDirectory(newDir);
        expect(fileManager.getRecordingsDirectory()).toBe(newDir);
    });
});