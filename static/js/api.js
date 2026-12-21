// Calls to Groq. Two modes, chosen automatically:
//   "server"  - a Python server (main.py) is behind the page and holds the Groq key  (normal / local use)
//   "browser" - the page is hosted as plain files (GitHub Pages etc.): the user pastes their OWN Groq key,
//               it is kept only in this browser, and the browser talks to Groq directly.
import { StoppedError } from "./audio.js";

export class ApiError extends Error {
  constructor(code, message, status) { super(message); this.code = code; this.status = status; }
}

function sleep(ms, signal) {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) return reject(new StoppedError("Stopped."));
    const t = setTimeout(resolve, ms);
    signal?.addEventListener("abort", () => { clearTimeout(t); reject(new StoppedError("Stopped.")); }, { once: true });
  });
}

// ---------- the user's own key (browser mode) ----------
const KEY_STORE = "rus:groqkey";
export const getBrowserKey = () => { try { return localStorage.getItem(KEY_STORE) || ""; } catch { return ""; } };
export function setBrowserKey(k) {
  try { if (k && k.trim()) localStorage.setItem(KEY_STORE, k.trim()); else localStorage.removeItem(KEY_STORE); } catch { /* ignore */ }
}

// ---------- which mode? ----------
let mode = null;                                    // "server" | "browser"
let serverKeySet = false;
export async function detectMode() {
  if (mode) return mode;
  try {
    const r = await fetch("api/status", { cache: "no-store" });
    const j = r.ok ? await r.json() : null;
    if (j && typeof j.key_set === "boolean") { mode = "server"; serverKeySet = j.key_set; return mode; }
  } catch { /* no server behind this page */ }
  mode = "browser";
  return mode;
}
export const apiMode = () => mode;

export async function getStatus() {
  await detectMode();
  return mode === "server" ? { key_set: serverKeySet, mode } : { key_set: !!getBrowserKey(), mode };
}

// ---------- talking to Groq straight from the browser ----------
const GROQ = "https://api.groq.com/openai/v1";

/** Groq writes "Please try again in 7.5s" in its 429 message (the browser cannot read the Retry-After header). */
function waitFromMessage(msg) {
  const m = String(msg || "").match(/try again in\s+([\d.]+)\s*(ms|s|m)\b/i);
  if (!m) return 20;
  const v = parseFloat(m[1]);
  return m[2].toLowerCase() === "ms" ? v / 1000 : m[2].toLowerCase() === "m" ? v * 60 : v;
}
function groqError(status, data, text) {
  const msg = data?.error?.message || String(text || "").slice(0, 300);
  if (status === 401) return { code: "bad_key", message: "Groq rejected your API key. Check it (top right) and try again." };
  if (status === 429) return { code: "rate_limit", message: `Groq rate limit reached: ${msg}`, retry_after: waitFromMessage(msg) };
  return { code: "groq_error", message: `Groq error ${status}: ${msg}` };
}

async function direct(url, init, signal) {
  const key = getBrowserKey();
  if (!key) return { ok: false, status: 400, data: { error: { code: "no_key", message: "Add your Groq key first (top right)." } } };
  let target, req;
  if (url.endsWith("transcribe")) {
    const file = init.body.get("file");
    if (file.size > 25 * 1024 * 1024) return { ok: false, status: 413, data: { error: { code: "too_big", message: "Audio part is over 25 MB." } } };
    const fd = new FormData();
    fd.append("file", file, "audio.wav");
    fd.append("model", "whisper-large-v3"); fd.append("language", "ur"); fd.append("temperature", "0");
    fd.append("response_format", "verbose_json");
    fd.append("timestamp_granularities[]", "word"); fd.append("timestamp_granularities[]", "segment");
    target = `${GROQ}/audio/transcriptions`;
    req = { method: "POST", headers: { Authorization: `Bearer ${key}` }, body: fd };
  } else {
    const { messages, plain } = JSON.parse(init.body);
    target = `${GROQ}/chat/completions`;
    const body = { model: "openai/gpt-oss-120b", messages, temperature: 0 };
    if (!plain) body.response_format = { type: "json_object" };
    req = { method: "POST", headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" }, body: JSON.stringify(body) };
  }
  const res = await fetch(target, { ...req, signal });
  const text = await res.text();
  let data = null;
  try { data = JSON.parse(text); } catch { /* not json */ }
  return res.ok ? { ok: true, status: res.status, data } : { ok: false, status: res.status, data: { error: groqError(res.status, data, text) } };
}

async function viaServer(url, init, signal) {
  const res = await fetch(url, { ...init, signal });
  let data = null;
  try { data = await res.json(); } catch { /* not json */ }
  return { ok: res.ok, status: res.status, data };
}

/** Call our API (server or Groq directly), retrying on Groq 429 after the wait Groq asked for. */
export async function callApi(url, init, { signal, onWait, maxTries = 6 } = {}) {
  await detectMode();
  const goDirect = mode === "browser" && /(transcribe|chat)$/.test(url);
  for (let attempt = 1; ; attempt++) {
    let r;
    try {
      r = goDirect ? await direct(url, init, signal) : await viaServer(url, init, signal);
    } catch (e) {
      if (e.name === "AbortError") throw new StoppedError("Stopped.");
      throw new ApiError("offline", goDirect ? "Cannot reach Groq. Check your internet connection." : "Cannot reach the local server. Is uvicorn still running?", 0);
    }
    if (r.ok) return r.data;
    const err = r.data?.error || {};
    if (r.status === 429 && attempt < maxTries) {
      const wait = Math.min(Math.max(err.retry_after ?? 20, 1), 120) + 1;
      for (let s = Math.ceil(wait); s > 0; s--) {
        onWait && onWait(s, attempt);
        await sleep(1000, signal);
      }
      continue;
    }
    throw new ApiError(err.code || "http", err.message || `Server error ${r.status}`, r.status);
  }
}

export async function transcribeBlob(blob, opts) {
  const fd = new FormData();
  fd.append("file", blob, "audio.wav");
  return callApi("api/transcribe", { method: "POST", body: fd }, opts);
}
