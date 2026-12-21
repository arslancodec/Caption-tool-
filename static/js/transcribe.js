// Step 2: audio -> parts -> Groq Whisper -> one list of words with global times.
import { extractAudio, planParts, toWavBlob, isSilent, MAX_UPLOAD_BYTES, NoAudioError } from "./audio.js";
import { transcribeBlob } from "./api.js";

/**
 * @param {File} file
 * @param {{onStage?:(text:string, frac:number, step:string, stepFrac:number, waitSeconds?:number)=>void, signal?:AbortSignal, maxChunkSec?:number}} o
 *   step is "extract" (reading the sound) or "listen" (Groq Whisper); stepFrac is 0..1 inside that step.
 * @returns {{duration:number, words:{word:string,start:number,end:number}[], segments:any[], parts:any[]}}
 */
export async function transcribeVideo(file, { onStage = () => {}, signal, maxChunkSec } = {}) {
  onStage("Reading the sound from the video…", 0, "extract", 0);
  const audio = await extractAudio(file, {
    signal, onProgress: (p) => onStage("Reading the sound from the video…", p * 0.25, "extract", p),
  });
  if (isSilent(audio.samples)) throw new NoAudioError("The sound in this video is silent, so there is nothing to subtitle.");

  const parts = planParts(audio.samples, maxChunkSec);
  const words = [], segments = [], info = [];
  for (let i = 0; i < parts.length; i++) {
    const [s, e] = parts[i];
    const offset = s / audio.sampleRate;
    const len = (e - s) / audio.sampleRate;
    const sf = i / parts.length;
    const base = 0.25 + 0.75 * sf;
    const label = parts.length > 1 ? ` (part ${i + 1} of ${parts.length})` : "";
    if (isSilent(audio.samples.subarray(s, e))) {
      info.push({ offset, length: len, skipped: true });
      continue;
    }
    const blob = toWavBlob(audio.samples, s, e);
    if (blob.size > MAX_UPLOAD_BYTES) throw new Error(`Audio part ${i + 1} is ${(blob.size / 1048576).toFixed(1)} MB, over the 25 MB limit.`);
    onStage(`Sending sound to Groq${label}…`, base, "listen", sf);
    const r = await transcribeBlob(blob, {
      signal,
      onWait: (sec) => onStage(`Groq rate limit reached. Waiting ${sec}s, then trying again${label}…`, base, "listen", sf, sec),
    });
    for (const w of r.words || []) words.push({ word: w.word, start: w.start + offset, end: w.end + offset });
    for (const g of r.segments || []) segments.push({ text: g.text, start: g.start + offset, end: g.end + offset });
    info.push({ offset, length: len, words: (r.words || []).length, bytes: blob.size });
  }
  onStage("Done.", 1, "listen", 1);
  return { duration: audio.duration, words, segments, parts: info };
}
