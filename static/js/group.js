// Step 3: words with timings -> subtitle lines (Urdu text only; Roman text comes in step 4).

export const DEFAULTS = { maxWords: 7, pause: 0.6, minDur: 0.3 };
const SENTENCE_END = /[۔.?!؟…]$/;

/** Trim, drop empties, and make times run forward (Whisper words can overlap). */
export function cleanWords(words) {
  const out = [];
  let prevEnd = 0;
  for (const w of words) {
    const text = String(w.word ?? "").trim();
    if (!text) continue;
    let s = Math.max(Number(w.start) || 0, prevEnd);
    let e = Math.max(Number(w.end) || 0, s + 0.08);
    out.push({ word: text, start: s, end: e });
    prevEnd = e;
  }
  return out;
}

/**
 * @param words  [{word,start,end}] with global times
 * @param segments  optional Whisper segments [{start,end}]; their ends count as sentence ends
 * @returns lines [{id,start,end,urdu}]
 */
export function groupWords(words, segments = [], opts = {}) {
  const { maxWords, pause, minDur } = { ...DEFAULTS, ...opts };
  const ws = cleanWords(words);
  if (!ws.length) return [];

  // which Whisper segment each word belongs to (by its midpoint)
  const segOf = ws.map((w) => {
    if (!segments.length) return 0;
    const mid = (w.start + w.end) / 2;
    const i = segments.findIndex((g) => mid <= g.end);
    return i < 0 ? segments.length - 1 : i;
  });

  // 1) cut into runs at pauses, sentence ends and segment changes
  const runs = [];
  let run = [];
  ws.forEach((w, i) => {
    run.push(w);
    const next = ws[i + 1];
    const hardBreak = !next
      || next.start - w.end > pause
      || SENTENCE_END.test(w.word)
      || segOf[i + 1] !== segOf[i];
    if (hardBreak) { runs.push(run); run = []; }
  });

  // 2) split long runs into evenly sized lines (no 1-word leftovers)
  const lines = [];
  for (const r of runs) {
    const n = Math.ceil(r.length / maxWords);
    const base = Math.floor(r.length / n), extra = r.length % n;
    let at = 0;
    for (let k = 0; k < n; k++) {
      const size = base + (k < extra ? 1 : 0);
      lines.push(r.slice(at, at + size));
      at += size;
    }
  }

  // 3) build lines; give very short ones a readable minimum without overlapping the next
  const out = lines.map((l, i) => ({
    id: i + 1,
    start: l[0].start,
    end: l[l.length - 1].end,
    urdu: l.map((w) => w.word).join(" "),
  }));
  out.forEach((l, i) => {
    const limit = i + 1 < out.length ? out[i + 1].start : Infinity;
    if (l.end - l.start < minDur) l.end = Math.min(l.start + minDur, limit);
    // when each Urdu word starts, as a fraction (0..1) of the line. Used for word-by-word captions.
    const dur = Math.max(0.05, l.end - l.start);
    let prev = 0;
    l.wf = lines[i].map((w, k) => {
      const f = k === 0 ? 0 : Math.min(0.98, Math.max(prev, (w.start - l.start) / dur));
      prev = f;
      return Math.round(f * 1000) / 1000;
    });
  });
  return out;
}
