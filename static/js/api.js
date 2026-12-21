// Calls to our own backend (which holds the Groq key). Handles 429 waits.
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

/** fetch + JSON, retrying on Groq 429 after the wait Groq asked for. */
export async function callApi(url, init, { signal, onWait, maxTries = 6 } = {}) {
  for (let attempt = 1; ; attempt++) {
    let res;
    try {
      res = await fetch(url, { ...init, signal });
    } catch (e) {
      if (e.name === "AbortError") throw new StoppedError("Stopped.");
      throw new ApiError("offline", "Cannot reach the local server. Is uvicorn still running?", 0);
    }
    let data = null;
    try { data = await res.json(); } catch { /* not json */ }
    if (res.ok) return data;
    const err = data?.error || {};
    if (res.status === 429 && attempt < maxTries) {
      const wait = Math.min(Math.max(err.retry_after ?? 20, 1), 120) + 1;
      for (let s = Math.ceil(wait); s > 0; s--) {
        onWait && onWait(s, attempt);
        await sleep(1000, signal);
      }
      continue;
    }
    throw new ApiError(err.code || "http", err.message || `Server error ${res.status}`, res.status);
  }
}

export const getStatus = () => callApi("/api/status", {});

export async function transcribeBlob(blob, opts) {
  const fd = new FormData();
  fd.append("file", blob, "audio.wav");
  return callApi("/api/transcribe", { method: "POST", body: fd }, opts);
}
