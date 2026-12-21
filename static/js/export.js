// Step 6: burn subtitles into an MP4. Frames are decoded, drawn with the SAME drawSubtitle()
// used by the preview, and re-encoded. The original audio is copied when the format allows.
import {
  Input, BlobSource, ALL_FORMATS, Output, Mp4OutputFormat, BufferTarget, StreamTarget,
  Conversion, ConversionCanceledError, QUALITY_HIGH,
} from "https://cdn.jsdelivr.net/npm/mediabunny@1.66.7/dist/bundles/mediabunny.min.mjs";
import { lineAt } from "./render.js";
import { isBehind } from "./captions.js";
import { drawOverlays } from "./compose.js";
import { isPageTitle } from "./titles.js";
import { ensureSubject, getMask, makeForeground, invalidateMask } from "./subject.js";
import { StoppedError } from "./audio.js";

/** Ask where to save BEFORE doing the work (must run right inside the click). Null if unsupported. */
export async function askSaveHandle(suggestedName) {
  if (!window.showSaveFilePicker) return null;
  try {
    return await window.showSaveFilePicker({
      suggestedName, types: [{ description: "MP4 video", accept: { "video/mp4": [".mp4"] } }],
    });
  } catch (e) {
    if (e.name === "AbortError") throw new StoppedError("Cancelled.");
    return null; // picker blocked: fall back to a normal download
  }
}

/**
 * @param file   the source video File
 * @param lines  [{start,end,text,words}]  from prepareLine(): the text to burn in and its word timings
 * @param style  {look,size,bottom}
 * @param o      { signal, onProgress(0..1), handle }  handle = FileSystemFileHandle from askSaveHandle
 * @returns Blob (when no handle was given) or null (when written straight to disk)
 */
export async function exportVideo(file, lines, style, opts = {}) {
  // The browser's hardware video encoder sometimes fails at random ("Encoding error"). Try again,
  // and for the last try use the slower but steadier software encoder.
  const tries = [{}, {}, { hardwareAcceleration: "prefer-software" }];
  let lastErr;
  for (let i = 0; i < tries.length; i++) {
    try {
      return await exportOnce(file, lines, style, { ...opts, videoOptions: { ...tries[i], ...(opts.videoOptions || {}) } });
    } catch (e) {
      lastErr = e;
      const codecFault = /encoding|decoding/i.test(`${e.name} ${e.message}`);
      if (e instanceof StoppedError || !codecFault || i === tries.length - 1) {
        // do not leave a half-written file behind
        if (opts.handle) { try { await opts.handle.remove(); } catch { /* not supported: file may remain */ } }
        throw e;
      }
      opts.onRetry && opts.onRetry(i + 1, tries[i + 1].hardwareAcceleration === "prefer-software");
    }
  }
  throw lastErr;
}

async function exportOnce(file, lines, style, { signal, onProgress = () => {}, handle = null, videoOptions = {}, maxSide = 0, titles = [] } = {}) {
  const input = new Input({ source: new BlobSource(file), formats: ALL_FORMATS });
  const track = await input.getPrimaryVideoTrack();
  if (!track) throw new Error("This file has no picture to export.");
  // size AFTER rotation, so phone videos stored sideways come out upright. H.264 needs even sizes.
  let W = await track.getDisplayWidth(), H = await track.getDisplayHeight();
  if (maxSide && Math.max(W, H) > maxSide) { const k = maxSide / Math.max(W, H); W = Math.round(W * k); H = Math.round(H * k); }
  W &= ~1; H &= ~1;
  const canvas = typeof OffscreenCanvas !== "undefined" ? new OffscreenCanvas(W, H) : Object.assign(document.createElement("canvas"), { width: W, height: H });
  const ctx = canvas.getContext("2d");
  const sorted = [...lines].filter((l) => l.text.trim()).sort((a, b) => a.start - b.start);

  // "behind subject" templates need the person cut out of every frame
  const behind = isBehind(style.template) || titles.some((x) => x.behind);
  let fgCanvas = null;
  if (behind) {
    if (!(await ensureSubject())) throw new Error("The subject detection model could not be loaded (it needs internet). Choose another template, or try again.");
    fgCanvas = typeof OffscreenCanvas !== "undefined" ? new OffscreenCanvas(W, H) : Object.assign(document.createElement("canvas"), { width: W, height: H });
    invalidateMask();
  }

  let writable = null, target;
  if (handle) {
    writable = await handle.createWritable();
    target = new StreamTarget(writable, { chunked: true, chunkSize: 8 * 1024 * 1024 });   // big writes are kinder to the disk
  } else target = new BufferTarget();
  const output = new Output({ format: new Mp4OutputFormat(), target });

  let conversion;
  try {
    conversion = await Conversion.init({
      input, output,
      video: {
        ...(videoOptions.bitrate ? {} : { quality: QUALITY_HIGH }),
        process: (sample) => {
          ctx.clearRect(0, 0, W, H);
          sample.draw(ctx, 0, 0, W, H);
          const ts = sample.timestamp, l = lineAt(sorted, ts);
          const act = titles.filter((x) => ts >= x.start && ts < x.end);
          if (l || act.length) {
            let fg;
            const needMask = behind && !act.some(isPageTitle) && ((l && isBehind(style.template)) || act.some((x) => x.behind));
            if (needMask) {                                 // cut the people out of the clean frame we just drew
              const mask = getMask(canvas, W, H, ts, 0.034);
              if (mask) fg = makeForeground(fgCanvas, canvas, mask, W, H);
            }
            drawOverlays(ctx, W, H, ts, { line: l, style, titles, fgFor: () => fg });
          }
          return canvas;
        },
        processedWidth: W, processedHeight: H,
        ...videoOptions,
      },
    });
    if (!conversion.isValid) {
      const why = (conversion.discardedTracks || []).map((d) => `${d.track?.type || "track"}: ${d.reason}`).join(", ");
      throw new Error("This browser cannot export this video" + (why ? ` (${why})` : "") + ". Try Chrome or Edge.");
    }
    conversion.onProgress = (p) => onProgress(p);
    if (signal) {
      if (signal.aborted) throw new StoppedError("Stopped.");
      signal.addEventListener("abort", () => conversion.cancel(), { once: true });
    }
    await conversion.execute();
  } catch (e) {
    if (writable) { try { await writable.abort(); } catch { /* ignore */ } }
    if (e instanceof ConversionCanceledError) throw new StoppedError("Stopped.");
    throw e;
  }
  if (writable) return null;                       // StreamTarget closes the file itself
  return new Blob([target.buffer], { type: "video/mp4" });
}
