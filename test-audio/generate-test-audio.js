// Simple script to generate a minimal WAV file for testing
const fs = require('fs');
const path = require('path');

function generateTestWav(filename, durationSeconds = 1, sampleRate = 44100) {
  const numSamples = durationSeconds * sampleRate;
  const numChannels = 1;
  const bitsPerSample = 16;
  const bytesPerSample = bitsPerSample / 8;
  const blockAlign = numChannels * bytesPerSample;
  const byteRate = sampleRate * blockAlign;
  const dataSize = numSamples * blockAlign;
  const fileSize = 36 + dataSize;

  const buffer = Buffer.alloc(44 + dataSize);
  let offset = 0;

  // RIFF header
  buffer.write('RIFF', offset); offset += 4;
  buffer.writeUInt32LE(fileSize, offset); offset += 4;
  buffer.write('WAVE', offset); offset += 4;

  // fmt chunk
  buffer.write('fmt ', offset); offset += 4;
  buffer.writeUInt32LE(16, offset); offset += 4; // chunk size
  buffer.writeUInt16LE(1, offset); offset += 2; // audio format (PCM)
  buffer.writeUInt16LE(numChannels, offset); offset += 2;
  buffer.writeUInt32LE(sampleRate, offset); offset += 4;
  buffer.writeUInt32LE(byteRate, offset); offset += 4;
  buffer.writeUInt16LE(blockAlign, offset); offset += 2;
  buffer.writeUInt16LE(bitsPerSample, offset); offset += 2;

  // data chunk
  buffer.write('data', offset); offset += 4;
  buffer.writeUInt32LE(dataSize, offset); offset += 4;

  // Generate simple sine wave audio data
  for (let i = 0; i < numSamples; i++) {
    const sample = Math.sin(2 * Math.PI * 440 * i / sampleRate) * 0.3; // 440Hz tone at 30% volume
    const intSample = Math.round(sample * 32767);
    buffer.writeInt16LE(intSample, offset);
    offset += 2;
  }

  fs.writeFileSync(filename, buffer);
  console.log(`Generated test audio file: ${filename}`);
}

// Generate test files
const testAudioDir = __dirname;

// English test audio (1 second, 440Hz tone)
generateTestWav(path.join(testAudioDir, 'test-english.wav'), 1);

// German test audio (2 seconds, 880Hz tone)
generateTestWav(path.join(testAudioDir, 'test-german.wav'), 2);

// Long test audio (5 seconds, mixed frequencies)
const longFilename = path.join(testAudioDir, 'test-long.wav');
const longDuration = 5;
const longSampleRate = 44100;
const longNumSamples = longDuration * longSampleRate;
const longDataSize = longNumSamples * 2; // 16-bit mono
const longFileSize = 36 + longDataSize;

const longBuffer = Buffer.alloc(44 + longDataSize);
let longOffset = 0;

// RIFF header for long file
longBuffer.write('RIFF', longOffset); longOffset += 4;
longBuffer.writeUInt32LE(longFileSize, longOffset); longOffset += 4;
longBuffer.write('WAVE', longOffset); longOffset += 4;

// fmt chunk
longBuffer.write('fmt ', longOffset); longOffset += 4;
longBuffer.writeUInt32LE(16, longOffset); longOffset += 4;
longBuffer.writeUInt16LE(1, longOffset); longOffset += 2;
longBuffer.writeUInt16LE(1, longOffset); longOffset += 2; // mono
longBuffer.writeUInt32LE(longSampleRate, longOffset); longOffset += 4;
longBuffer.writeUInt32LE(longSampleRate * 2, longOffset); longOffset += 4;
longBuffer.writeUInt16LE(2, longOffset); longOffset += 2;
longBuffer.writeUInt16LE(16, longOffset); longOffset += 2;

// data chunk
longBuffer.write('data', longOffset); longOffset += 4;
longBuffer.writeUInt32LE(longDataSize, longOffset); longOffset += 4;

// Generate mixed frequency audio data
for (let i = 0; i < longNumSamples; i++) {
  const time = i / longSampleRate;
  const freq1 = 440; // A4
  const freq2 = 554.37; // C#5
  const sample = (Math.sin(2 * Math.PI * freq1 * time) + Math.sin(2 * Math.PI * freq2 * time)) * 0.15;
  const intSample = Math.round(sample * 32767);
  longBuffer.writeInt16LE(intSample, longOffset);
  longOffset += 2;
}

fs.writeFileSync(longFilename, longBuffer);
console.log(`Generated long test audio file: ${longFilename}`);

console.log('Test audio files generated successfully!');