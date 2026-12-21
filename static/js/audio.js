// Audio extraction (16 kHz mono) and splitting at quiet moments. Runs fully in the browser.
import {
  Input, BlobSource, ALL_FORMATS, Output, WavOutputFormat, BufferTarget,
  Conversion, ConversionCanceledError,
} from "https://cdn.jsdelivr.net/npm/mediabunny@1.66.7/dist/bundles/mediabunny.min.mjs";

export const SAMPLE_RATE = 16000;
export const MAX_CHUNK_SEC = 300;         // 5 minutes
export const MAX_UPLOAD_BYTES = 24 * 1024 * 1024; // keep under Groq's 25 MB

export class NoAudioError extends Error {}
export class StoppedError extends Error {}

/** Read the video's sound as mono 16 kHz Int16 samples. */
export async function extractAudio(file, { onProgress, signal } = {}) {
  const input = new Input({ source: new BlobSource(file), formats: ALL_FORMATS });
  let conversion;
  try {
    const track = await input.getPrimaryAudioTrack();
    if (!track) throw new NoAudioError("This video has no sound track, so there is nothing to subtitle.");
    const output = new Output({ format: new WavOutputFormat(), target: new BufferTarget() });
    conversion = await Conversion.init({
      input, output,
      video: { discard: true },
      audio: { numberOfChannels: 1, sampleRate: SAMPLE_RATE },
    });
    if (!conversion.isValid) {
      throw new Error("Could not read the sound of this video (unsupported audio format).");
    }
    conversion.onProgress = (p) => onProgress && onProgress(p);
    if (signal) {
      if (signal.aborted) throw new StoppedError("Stopped.");
      signal.addEventListener("abort", () => conversion.cancel(), { once: true });
    }
    await conversion.execute();
    return parseWav(output.target.buffer);
  } catch (e) {
    if (e instanceof ConversionCanceledError) throw new StoppedError("Stopped.");
    throw e;
  } finally {
    // input is released by the GC; Mediabunny keeps no open handles for Blob sources
  }
}

function parseWav(buf) {
  const dv = new DataView(buf);
  let pos = 12, rate = SAMPLE_RATE, channels = 1, bits = 16, dataStart = -1, dataLen = 0;
  while (pos + 8 <= dv.byteLength) {
    const id = String.fromCharCode(dv.getUint8(pos), dv.getUint8(pos + 1), dv.getUint8(pos + 2), dv.getUint8(pos + 3));
    let size = dv.getUint32(pos + 4, true);
    if (id === "fmt ") {
      channels = dv.getUint16(pos + 10, true);
      rate = dv.getUint32(pos + 12, true);
      bits = dv.getUint16(pos + 22, true);
    } else if (id === "data") {
      dataStart = pos + 8;
      if (size === 0 || size === 0xffffffff || dataStart + size > dv.byteLength) size = dv.byteLength - dataStart;
      dataLen = size;
      break;
    }
    pos += 8 + size + (size & 1);
  }
  if (dataStart < 0) throw new Error("Extracted audio was empty.");
  if (bits !== 16 || channels !== 1 || rate !== SAMPLE_RATE) {
    throw new Error(`Unexpected audio format (${rate} Hz, ${channels} ch, ${bits}-bit).`);
  }
  const n = Math.floor(dataLen / 2);
  const samples = new Int16Array(n);
  for (let i = 0; i < n; i++) samples[i] = dv.getInt16(dataStart + i * 2, true);
  return { samples, sampleRate: rate, duration: n / rate };
}

/** RMS loudness (0..1) in frames of `frameSec`. */
function frameLevels(samples, frameSec) {
  const len = Math.round(frameSec * SAMPLE_RATE);
  const n = Math.floor(samples.length / len);
  const out = new Float32Array(n);
  for (let f = 0; f < n; f++) {
    let sum = 0;
    const s = f * len;
    for (let i = 0; i < len; i++) { const v = samples[s + i] / 32768; sum += v * v; }
    out[f] = Math.sqrt(sum / len);
  }
  return out;
}

/** True if the sound is basically silence (no speech to transcribe). */
export function isSilent(samples) {
  if (!samples.length) return true;
  const lv = frameLevels(samples, 0.1);
  let loud = 0;
  for (const v of lv) if (v > 0.01) loud++;   // above about -40 dB
  return loud < 3;                            // fewer than 0.3 s of anything
}

/**
 * Plan [startSample, endSample) parts. Short audio stays whole. Long audio is cut
 * at the quietest 0.3 s found in the last 60 s before each 5 minute limit.
 */
export function planParts(samples, maxSec = MAX_CHUNK_SEC) {
  const total = samples.length;
  const max = Math.round(maxSec * SAMPLE_RATE);
  if (total <= max) return [[0, total]];
  const frameSec = 0.05, frame = Math.round(frameSec * SAMPLE_RATE);
  const lv = frameLevels(samples, frameSec);
  const win = 6; // 6 frames = 0.3 s
  const lookBack = Math.min(60, maxSec * 0.4);
  const parts = [];
  let start = 0;
  while (total - start > max) {
    const hardEnd = start + max;
    const from = Math.max(Math.floor((hardEnd - lookBack * SAMPLE_RATE) / frame), Math.floor(start / frame) + 1);
    const to = Math.floor(hardEnd / frame) - win;
    let best = to, bestVal = Infinity;
    for (let f = from; f <= to; f++) {
      let s = 0;
      for (let k = 0; k < win; k++) s += lv[f + k];
      if (s < bestVal) { bestVal = s; best = f; }
    }
    const cut = (best + win / 2) * frame;
    parts.push([start, cut]);
    start = cut;
  }
  parts.push([start, total]);
  return parts;
}

/** 16-bit mono WAV file for a slice of samples. */
export function toWavBlob(samples, start, end) {
  const n = end - start;
  const buf = new ArrayBuffer(44 + n * 2);
  const dv = new DataView(buf);
  const w = (o, s) => { for (let i = 0; i < s.length; i++) dv.setUint8(o + i, s.charCodeAt(i)); };
  w(0, "RIFF"); dv.setUint32(4, 36 + n * 2, true); w(8, "WAVE"); w(12, "fmt ");
  dv.setUint32(16, 16, true); dv.setUint16(20, 1, true); dv.setUint16(22, 1, true);
  dv.setUint32(24, SAMPLE_RATE, true); dv.setUint32(28, SAMPLE_RATE * 2, true);
  dv.setUint16(32, 2, true); dv.setUint16(34, 16, true); w(36, "data"); dv.setUint32(40, n * 2, true);
  new Int16Array(buf, 44, n).set(samples.subarray(start, end));
  return new Blob([buf], { type: "audio/wav" });
}
