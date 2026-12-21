// "Behind subject" text needs to know where the person is in every frame.
// This uses Google's MediaPipe image segmenter, running on YOUR computer in the browser (nothing is uploaded).
// The library and a small model are downloaded once from jsDelivr / Google Storage.
const V = "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14";
const GS = "https://storage.googleapis.com/mediapipe-models/image_segmenter";
const MODELS = {
  fast: { url: `${GS}/selfie_segmenter/float16/latest/selfie_segmenter.tflite`, person: (r) => r.confidenceMasks[0] },
  accurate: { url: `${GS}/deeplab_v3/float32/latest/deeplab_v3.tflite`, person: (r) => r.confidenceMasks[15] },   // class 15 = person
};
const QKEY = "rus:subjectq";

let vision = null, fileset = null, seg = null, segQ = null, loading = null, loadingQ = null;
let state = "idle";                                   // idle | loading | ready | error
let quality = (() => { try { return localStorage.getItem(QKEY) === "accurate" ? "accurate" : "fast"; } catch { return "fast"; } })();
const listeners = new Set();
function setState(s) { state = s; listeners.forEach((f) => f(s)); }

export const onSubjectState = (fn) => listeners.add(fn);
export const subjectState = () => state;
export const subjectQuality = () => quality;
export function setSubjectQuality(q) {
  quality = q === "accurate" ? "accurate" : "fast";
  try { localStorage.setItem(QKEY, quality); } catch { /* ignore */ }
  invalidateMask();
}

/** Load the library and the model. Resolves true when ready, false if it could not be loaded. */
export function ensureSubject() {
  const q = quality;
  if (seg && segQ === q) return Promise.resolve(true);
  if (loading && loadingQ === q) return loading;
  setState("loading"); loadingQ = q;
  loading = (async () => {
    try {
      vision ??= await import(`${V}/vision_bundle.mjs`);
      fileset ??= await vision.FilesetResolver.forVisionTasks(`${V}/wasm`);
      if (seg) { seg.close(); seg = null; }
      seg = await vision.ImageSegmenter.createFromOptions(fileset, {
        baseOptions: { modelAssetPath: MODELS[q].url, delegate: "CPU" },
        runningMode: "IMAGE", outputConfidenceMasks: true, outputCategoryMask: false,
      });
      segQ = q; setState("ready");
      return true;
    } catch (e) {
      console.warn("Subject detection could not be loaded:", e);
      seg = null; setState("error");
      return false;
    } finally { loading = null; }
  })();
  return loading;
}

// ---------- the person mask ----------
const small = document.createElement("canvas"), sctx = small.getContext("2d", { willReadFrequently: true });
const maskC = document.createElement("canvas"), mctx = maskC.getContext("2d");
let lastKey = -1e9, lastTag = "";
export function invalidateMask() { lastKey = -1e9; lastTag = ""; }

/**
 * A small canvas whose alpha is 1 where a person is. `source` is a video, canvas or image of size w x h.
 * `key` is the time of the frame; the previous mask is reused when `key` is within `maxAge` seconds of it.
 */
export function getMask(source, w, h, key, maxAge = 0.03) {
  if (!seg) return null;
  const tag = `${w}x${h}|${segQ}`;
  if (tag === lastTag && Math.abs(key - lastKey) <= maxAge && maskC.width) return maskC;
  const k = Math.min(1, 320 / Math.max(w, h));
  const sw = Math.max(16, Math.round(w * k)), sh = Math.max(16, Math.round(h * k));
  if (small.width !== sw || small.height !== sh) { small.width = sw; small.height = sh; }
  sctx.drawImage(source, 0, 0, sw, sh);
  const res = seg.segment(small);
  const m = MODELS[segQ].person(res);
  if (!m) { res.close(); return null; }
  const p = m.getAsFloat32Array(), mw = m.width, mh = m.height;
  if (maskC.width !== mw || maskC.height !== mh) { maskC.width = mw; maskC.height = mh; }
  const id = mctx.createImageData(mw, mh), d = id.data;
  for (let i = 0; i < p.length; i++) {
    const x = Math.min(1, Math.max(0, (p[i] - 0.35) / 0.3));          // harden the soft edge a little
    d[i * 4 + 3] = Math.round(x * x * (3 - 2 * x) * 255);
  }
  mctx.putImageData(id, 0, 0);
  res.close();
  lastKey = key; lastTag = tag;
  return maskC;
}

/**
 * Cut the people out of `src` (a canvas or video holding the frame) into `fgCanvas` and return a function that
 * paints that cut-out onto another canvas. Called between the "behind" text and the front text.
 */
export function makeForeground(fgCanvas, src, mask, w, h) {
  if (fgCanvas.width !== w || fgCanvas.height !== h) { fgCanvas.width = w; fgCanvas.height = h; }
  const c = fgCanvas.getContext("2d");
  c.globalCompositeOperation = "source-over";
  c.clearRect(0, 0, w, h);
  c.drawImage(src, 0, 0, w, h);
  c.globalCompositeOperation = "destination-in";
  c.filter = `blur(${Math.max(1, w / 540)}px)`;                         // soft edge
  c.drawImage(mask, 0, 0, w, h);
  c.filter = "none";
  c.globalCompositeOperation = "source-over";
  return (ctx) => ctx.drawImage(fgCanvas, 0, 0);
}
