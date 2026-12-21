// Audio loudness "peaks" for the timeline waveform. Reads the video's sound in the browser.
import { extractAudio, SAMPLE_RATE } from "./audio.js";

const BIN = 160; // samples per peak = 10 ms at 16 kHz

/** @returns {{peaks: Float32Array, binSec: number} | null}  null when the video has no sound. */
export async function computePeaks(file, { signal } = {}) {
  let audio;
  try { audio = await extractAudio(file, { signal }); }
  catch { return null; }                       // no sound track, stopped, or unreadable
  const { samples } = audio;
  const n = Math.floor(samples.length / BIN);
  const peaks = new Float32Array(n);
  let max = 1e-6;
  for (let i = 0; i < n; i++) {
    let m = 0;
    const s = i * BIN;
    for (let k = 0; k < BIN; k++) { const v = Math.abs(samples[s + k]); if (v > m) m = v; }
    peaks[i] = m / 32768;
    if (peaks[i] > max) max = peaks[i];
  }
  for (let i = 0; i < n; i++) peaks[i] = Math.pow(peaks[i] / max, 0.6);   // lift quiet speech so it stays visible
  return { peaks, binSec: BIN / SAMPLE_RATE };
}
