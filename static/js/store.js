// Subtitle lines + undo + saving in the browser (localStorage), so a refresh loses nothing.
const MAX_UNDO = 100;
const STYLE_KEY = "rus:style";

let lines = [];
let titles = [];         // [{id,tpl,start,end,x,y,scale,rot,accent,anim,font,behind,f:{…}}]
let nextTitleId = 1;          // [{id,start,end,roman,urdu}]
let nextId = 1;
let undoStack = [];
let fileKey = null;
const LANG_KEY = "rus:lang";
const prefLang = () => { try { return localStorage.getItem(LANG_KEY) === "urdu" ? "urdu" : "roman"; } catch { return "roman"; } };
export const rememberLang = (v) => { try { localStorage.setItem(LANG_KEY, v); } catch { /* ignore */ } };
let meta = { names: "", maxWords: 7, lang: prefLang() };
let lastTextEdit = { id: null, at: 0 };
const listeners = new Set();
let saveTimer = null;

export const getLines = () => lines;
export const getMeta = () => meta;
export const canUndo = () => undoStack.length > 0;
export function subscribe(fn) { listeners.add(fn); return () => listeners.delete(fn); }

/** kind: "structure" (rebuild the list) or "text" (only redraw preview) */
function emit(kind = "structure") {
  listeners.forEach((f) => f(kind));
  clearTimeout(saveTimer);
  saveTimer = setTimeout(save, 400);
}

function push() {
  undoStack.push(JSON.stringify({ lines, titles }));
  if (undoStack.length > MAX_UNDO) undoStack.shift();
}

// ---- persistence ----
export const keyForFile = (f) => `rus:file:${f.name}:${f.size}:${f.lastModified}`;

function save() {
  if (!fileKey) return;
  try { localStorage.setItem(fileKey, JSON.stringify({ lines, titles, nextId, nextTitleId, meta, savedAt: Date.now() })); }
  catch { /* storage full or blocked: editing still works */ }
}

export function setMeta(patch) { meta = { ...meta, ...patch }; clearTimeout(saveTimer); saveTimer = setTimeout(save, 400); }

/** Switch to a file. Returns the saved info if edits were restored, else null. */
export function openFile(file) {
  fileKey = keyForFile(file);
  undoStack = []; lines = []; titles = []; nextTitleId = 1; meta = { names: "", maxWords: 7, lang: prefLang() };
  try {
    const d = JSON.parse(localStorage.getItem(fileKey) || "null");
    if (d && ((Array.isArray(d.lines) && d.lines.length) || (Array.isArray(d.titles) && d.titles.length))) {
      lines = Array.isArray(d.lines) ? d.lines : [];
      titles = Array.isArray(d.titles) ? d.titles : [];
      nextId = d.nextId || lines.reduce((m, l) => Math.max(m, l.id), 0) + 1;
      nextTitleId = d.nextTitleId || titles.reduce((m, t) => Math.max(m, t.id), 0) + 1;
      meta = { ...meta, ...(d.meta || {}) };
      emit("structure");
      return lines.length ? { count: lines.length, savedAt: d.savedAt } : null;
    }
  } catch { /* ignore broken data */ }
  emit("structure");
  return null;
}

export function clearSaved() { if (fileKey) localStorage.removeItem(fileKey); }

export function loadStyle() {
  try { return JSON.parse(localStorage.getItem(STYLE_KEY) || "null"); } catch { return null; }
}
export function saveStyle(s) { try { localStorage.setItem(STYLE_KEY, JSON.stringify(s)); } catch { /* ignore */ } }

// ---- changes ----
/** Replace everything (new subtitles). Resets undo. */
export function setLines(newLines) {
  nextId = 1;
  lines = newLines.map((l) => ({ id: nextId++, start: l.start, end: l.end, roman: l.roman || "", urdu: l.urdu || "", wf: l.wf }));
  undoStack = [];
  emit("structure");
  return lines;
}
/** Same lines, changed in place from outside (progress while writing). */
export function refresh() { emit("structure"); }
export function clearUndo() { undoStack = []; emit("structure"); }

/** Edit the text of one language: field is "roman" or "urdu". */
export function editText(id, text, field = "roman") {
  const l = lines.find((x) => x.id === id);
  if (!l || l[field] === text) return;
  const now = Date.now();
  if (lastTextEdit.id !== id || now - lastTextEdit.at > 1500) push();   // typing in one go = one undo step
  lastTextEdit = { id, at: now };
  l[field] = text;
  emit("text");
}

export function editTime(id, field, value) {
  const i = lines.findIndex((x) => x.id === id);
  if (i < 0 || !Number.isFinite(value)) return;
  const l = lines[i];
  value = Math.max(0, value);
  if (field === "start") value = Math.min(value, l.end - 0.1);
  else value = Math.max(value, l.start + 0.1);
  if (value === l[field]) return;
  push();
  l[field] = Math.round(value * 100) / 100;
  emit("structure");
}

export function removeLine(id) {
  const i = lines.findIndex((x) => x.id === id);
  if (i < 0) return;
  push();
  lines.splice(i, 1);
  emit("structure");
}

export function joinWithNext(id) {
  const i = lines.findIndex((x) => x.id === id);
  if (i < 0 || i + 1 >= lines.length) return false;
  push();
  const a = lines[i], b = lines[i + 1];
  a.roman = [a.roman, b.roman].filter(Boolean).join(" ");
  a.urdu = [a.urdu, b.urdu].filter(Boolean).join(" ");
  if (a.wf && b.wf) {                          // merge the word timings of both lines
    const total = Math.max(0.05, Math.max(a.end, b.end) - a.start), durA = a.end - a.start, durB = b.end - b.start, offB = b.start - a.start;
    a.wf = [...a.wf.map((f) => (f * durA) / total), ...b.wf.map((f) => (offB + f * durB) / total)].map((f) => Math.round(f * 1000) / 1000);
  } else a.wf = undefined;
  a.end = Math.max(a.end, b.end);
  lines.splice(i + 1, 1);
  emit("structure");
  return true;
}

/**
 * Split at the word boundary nearest to `caret` (a character position in the text of `field`).
 * The other language is split in the same proportion.
 */
export function splitLine(id, caret, field = "roman") {
  const i = lines.findIndex((x) => x.id === id);
  if (i < 0) return false;
  const other = field === "roman" ? "urdu" : "roman";
  const l = lines[i];
  const text = l[field];
  const words = text.split(/\s+/).filter(Boolean);
  if (words.length < 2) return false;
  // boundary positions (character index after each word, except the last)
  let pos = 0, best = 1, bestDist = Infinity;
  const bounds = [];
  for (let k = 0; k < words.length - 1; k++) {
    pos = text.indexOf(words[k], pos) + words[k].length;
    bounds.push(pos);
  }
  const target = Number.isFinite(caret) && caret > 0 && caret < text.length ? caret : text.length / 2;
  bounds.forEach((b, k) => { const d = Math.abs(b - target); if (d < bestDist) { bestDist = d; best = k + 1; } });

  const left = words.slice(0, best).join(" "), right = words.slice(best).join(" ");
  const ow = l[other].split(/\s+/).filter(Boolean);
  const ko = ow.length >= 2 ? Math.min(ow.length - 1, Math.max(1, Math.round((best / words.length) * ow.length))) : ow.length;
  let frac = left.length / (left.length + right.length);
  const wfOk = Array.isArray(l.wf) && l.wf.length === words.length;       // real word timings: split exactly there
  if (wfOk && l.wf[best] > 0.02 && l.wf[best] < 0.98) frac = l.wf[best];
  const mid = Math.round((l.start + (l.end - l.start) * frac) * 100) / 100;

  push();
  const second = { id: nextId++, start: mid, end: l.end, roman: "", urdu: "" };
  second[field] = right; second[other] = ow.slice(ko).join(" ");
  if (wfOk && frac === l.wf[best]) {
    const fk = l.wf[best];
    second.wf = l.wf.slice(best).map((f) => Math.round(((f - fk) / (1 - fk)) * 1000) / 1000);
    l.wf = l.wf.slice(0, best).map((f) => Math.round((f / fk) * 1000) / 1000);
  } else { l.wf = undefined; second.wf = undefined; }
  const first = ow.slice(0, ko).join(" ");
  l[field] = left; l[other] = first; l.end = mid;
  lines.splice(i + 1, 0, second);
  emit("structure");
  return true;
}

/** Set the word timing of a line (fractions 0..1 of the line). `step` = start a new undo step. */
export function setWf(id, wf, step = true) {
  const l = lines.find((x) => x.id === id);
  if (!l) return;
  if (step) push();
  l.wf = wf;
  emit("text");
}

export function undo() {
  if (!undoStack.length) return false;
  const snap = JSON.parse(undoStack.pop());
  if (Array.isArray(snap)) lines = snap;                    // older snapshot format
  else { lines = snap.lines; titles = snap.titles || []; }
  emit("structure");
  return true;
}

// ---------- titles ----------
export const getTitles = () => titles;
let lastTitleEdit = { key: null, at: 0 };

export function addTitle(t) {
  push();
  const title = { id: nextTitleId++, scale: 1, rot: 0, x: null, y: null, accent: null, anim: null, font: null, behind: false, f: {}, ...t };
  titles.push(title);
  emit("titles");
  return title;
}
/** Change a title. `key` names the control, so typing in one box is one undo step. `light` = no list rebuild. */
export function updateTitle(id, patch, key = null, light = false) {
  const t = titles.find((x) => x.id === id);
  if (!t) return;
  const now = Date.now();
  if (!key || lastTitleEdit.key !== key || now - lastTitleEdit.at > 1500) push();
  lastTitleEdit = { key, at: now };
  const { f, ...rest } = patch;
  Object.assign(t, rest);
  if (f) t.f = { ...t.f, ...f };
  emit(light ? "titlesLight" : "titles");
}
export function removeTitle(id) {
  const i = titles.findIndex((x) => x.id === id);
  if (i < 0) return;
  push(); titles.splice(i, 1); emit("titles");
}
export function duplicateTitle(id) {
  const t = titles.find((x) => x.id === id);
  if (!t) return null;
  push();
  const len = t.end - t.start;
  const copy = { ...JSON.parse(JSON.stringify(t)), id: nextTitleId++, start: t.end, end: t.end + len };
  titles.push(copy); emit("titles");
  return copy;
}
