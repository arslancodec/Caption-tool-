// Step 4: Urdu subtitle lines -> Roman Urdu (full spelling) via the backend.
import { callApi, ApiError } from "./api.js";

export const BATCH_SIZE = 35;
const URDU_LETTERS = /[\u0600-\u06FF\u0750-\u077F\uFB50-\uFDFF\uFE70-\uFEFF]/;

export const SYSTEM_PROMPT = `You convert Urdu subtitle lines into Roman Urdu (Urdu written with English letters), using FULL, clear spelling.

SPELLING RULES
- Use full spelling, never short message spelling such as "ma", "ha", "aj", "kia", "nai" or "bht".
- میں = main when it means "I", and mein when it means "in".
- ہے = hai, ہیں = hain, ہوں = hoon, تھا = tha, تھی = thi.
- آج = aaj, کیا = kya, نہیں = nahi, بہت = bohat, اور = aur.
- یہ = yeh, وہ = woh, آپ = aap, ہم = hum, پر = par, کر = kar.
- Spell the same word the same way through the whole video.
- Use lowercase, with capital letters for names of people and places.
- Write English words in normal English spelling (ویڈیو = video).
- Do not translate. Keep the word order. Put no full stop at the end of a line. Never output Urdu letters.
- Keep digits as digits.

EXAMPLE
Urdu: آج میں بادشاہی مسجد میں گھومنے آیا
Roman: aaj main Badshahi Masjid mein ghoomne aaya

OUTPUT FORMAT
Reply with JSON only, exactly: {"lines":[{"n":<line number>,"roman":"<Roman Urdu text>"}]}
Return every line you were given, once, using the same line numbers. Each line stays its own line: never merge, split or skip lines.`;

function userPrompt(batch, names, context, spellings) {
  let p = "";
  if (names.trim()) p += `NAMES AND PLACES in this video (spell them exactly like this when they appear):\n${names.trim()}\n\n`;
  if (spellings.length) p += `Spellings already used earlier in this video (stay consistent with them):\n${spellings.join(", ")}\n\n`;
  if (context.length) p += `Previous lines, for context only (do not output them):\n${context.map((c) => `${c.urdu}  =>  ${c.roman}`).join("\n")}\n\n`;
  p += "Convert these lines:\n" + batch.map((l) => `${l.n}: ${l.urdu}`).join("\n");
  return p;
}

/** Remove trailing punctuation and extra spaces. */
function tidy(s) {
  return String(s).replace(/\s+/g, " ").trim().replace(/[.,;:!?۔،؟…]+$/, "").trim();
}

function parseReply(data) {
  const text = data?.choices?.[0]?.message?.content ?? "";
  let obj;
  try { obj = JSON.parse(text); }
  catch {
    const m = text.match(/\{[\s\S]*\}/);
    if (!m) return new Map();
    try { obj = JSON.parse(m[0]); } catch { return new Map(); }
  }
  const arr = Array.isArray(obj) ? obj : obj.lines || obj.subtitles || [];
  const out = new Map();
  for (const it of arr) {
    const n = Number(it.n ?? it.line ?? it.id);
    const r = tidy(it.roman ?? it.text ?? "");
    if (Number.isFinite(n) && r && !URDU_LETTERS.test(r)) out.set(n, r);
  }
  return out;
}

async function askBatch(batch, names, context, spellings, opts, plain = false) {
  const data = await callApi("api/chat", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      plain,                                        // true = ask without Groq's strict JSON mode (we read the reply leniently)
      messages: [
        { role: "system", content: SYSTEM_PROMPT },
        { role: "user", content: userPrompt(batch, names, context, spellings) },
      ],
    }),
  }, opts);
  return parseReply(data);
}

// Groq sometimes says "Failed to validate JSON" when the model's answer is not clean JSON.
const isJsonFail = (e) => e instanceof ApiError && e.status === 400 && /validate json|json_validate|failed_generation/i.test(`${e.message} ${e.code}`);

/** Ask for a batch; on a JSON failure ask again in plain mode, then in two smaller halves. */
async function askSafe(batch, names, context, spellings, opts) {
  try { return await askBatch(batch, names, context, spellings, opts, false); }
  catch (e) { if (!isJsonFail(e)) throw e; }
  try { return await askBatch(batch, names, context, spellings, opts, true); }
  catch (e) { if (!isJsonFail(e)) throw e; }
  if (batch.length <= 4) {
    throw new ApiError("format", "The AI could not format its answer this time. Your Urdu text is ready: press “Write missing lines” to try again.", 400);
  }
  const mid = Math.ceil(batch.length / 2);
  const first = await askSafe(batch.slice(0, mid), names, context, spellings, opts);
  const second = await askSafe(batch.slice(mid), names, context, spellings, opts);
  return new Map([...first, ...second]);
}

/**
 * Fills `roman` on each line. Lines that never come back stay "" and are returned in `failed`.
 * @param lines [{id,urdu,...}]
 */
export async function romanize(lines, { names = "", signal, onProgress = () => {}, onWait, batchSize = BATCH_SIZE } = {}) {
  const opts = { signal, onWait };
  const total = lines.length;
  let done = 0;
  const failed = [];
  for (let i = 0; i < total; i += batchSize) {
    const slice = lines.slice(i, i + batchSize);
    const items = slice.map((l, k) => ({ n: k + 1, urdu: l.urdu, ref: l }));   // numbers restart in every batch
    const result = new Map();
    // first ask, then up to 2 more asks for whatever is still missing
    for (let attempt = 0; attempt < 3; attempt++) {
      const todo = items.filter((it) => !result.has(it.n));
      if (!todo.length) break;
      const prev = lines.slice(Math.max(0, i - 3), i).filter((l) => l.roman).map((l) => ({ urdu: l.urdu, roman: l.roman }));
      const got = await askSafe(todo.map(({ n, urdu }) => ({ n, urdu })), names, attempt === 0 ? prev : [], [], opts);
      for (const it of todo) if (got.has(it.n)) result.set(it.n, got.get(it.n));
    }
    for (const it of items) {
      if (result.has(it.n)) it.ref.roman = result.get(it.n);
      else { it.ref.roman = ""; failed.push(it.ref.id); }
    }
    done += slice.length;
    onProgress(done / total, `${done} of ${total} lines`);
  }
  return { failed };
}
