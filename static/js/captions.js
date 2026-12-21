// Caption templates: word-by-word highlighting and animation.
// drawCaption() is the ONE routine used by the preview, the template thumbnails and the MP4 export.
import { drawSubtitle, isUrdu, URDU_FONTS, FONTS } from "./render.js";

const HEX = /^#[0-9a-f]{6}$/i;
const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const easeOutCubic = (t) => 1 - Math.pow(1 - t, 3);
const easeOutBack = (t) => { const c1 = 1.70158, c3 = c1 + 1; return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2); };
function easeOutBounce(x) {
  const n1 = 7.5625, d1 = 2.75;
  if (x < 1 / d1) return n1 * x * x;
  if (x < 2 / d1) return n1 * (x -= 1.5 / d1) * x + 0.75;
  if (x < 2.5 / d1) return n1 * (x -= 2.25 / d1) * x + 0.9375;
  return n1 * (x -= 2.625 / d1) * x + 0.984375;
}

function mixWithBlack(hex, k) {
  const c = [1, 3, 5].map((i) => Math.round(parseInt(hex.slice(i, i + 2), 16) * (1 - k)));
  return `rgb(${c[0]},${c[1]},${c[2]})`;
}
function roundRectPath(ctx, x, y, w, h, r) {
  r = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}
/** Colour of the extruded (3D) side of letters. */
const extrudeColor = (e, accent) => (e.c === "accent" ? mixWithBlack(accent, 0.5) : e.c);

// ---------- fonts used by the templates (stacks fall back to system fonts) ----------
export const DISPLAY = {
  modern: FONTS.modern.stack,
  anton: 'Anton, Impact, "Arial Black", sans-serif',
  bebas: '"Bebas Neue", Impact, "Arial Narrow", sans-serif',
  mont: 'Montserrat, "Segoe UI", "Helvetica Neue", Arial, sans-serif',
  poppins: 'Poppins, "Segoe UI", "Helvetica Neue", Arial, sans-serif',
  pacifico: 'Pacifico, "Segoe Print", "Bradley Hand", cursive',
  pixel: '"Press Start 2P", "Courier New", monospace',
  playfair: '"Playfair Display", Georgia, "Times New Roman", serif',
  playfairUp: '"Playfair Display", Georgia, "Times New Roman", serif',
  bangers: 'Bangers, Impact, "Arial Black", sans-serif',
  bungee: 'Bungee, Impact, "Arial Black", sans-serif',
  marker: '"Permanent Marker", "Segoe Print", "Bradley Hand", cursive',
  mono: '"Courier New", Courier, "Lucida Console", monospace',
};

/** Set the canvas font (and letter spacing, where the browser has it) for a template or role. */
function setFont(ctx, spec, fs, ur, uf) {
  const family = ur ? uf.stack : DISPLAY[spec.font] || DISPLAY.modern;
  const weight = ur ? (spec.weight >= 700 ? 700 : 400) : spec.weight;
  ctx.font = `${spec.italic && !ur ? "italic " : ""}${weight} ${fs}px ${family}`;
  if ("letterSpacing" in ctx) ctx.letterSpacing = !ur && spec.track ? `${(spec.track * fs).toFixed(2)}px` : "0px";
}

// ---------- the template catalog ----------
// font/weight/italic/upper/track: type.  size: multiplier on the Size slider.
// text: normal colour. accent: highlight colour (the Variants change it). dim: opacity of words not yet spoken.
// hl: how the spoken word is marked: "color" | "scale" | "pill" | "underline" | "fill" (colour sweeps across)
//     | "swipe" (marker swipe) | "circle" (hand-drawn ring) | "none".
// reveal: "all" | "word" (words appear as they are spoken).
// wordAnim: none | pop | rise | bounce | slide | wave | drop | zoom | flip | spin | blur | elastic.
// fx: shake | flicker | glitch.  letters: pop | type | rainbow | wave (each letter animates).
// lineAnim: none | fade | slide | pop.  stroke {w,c}, shadow {x,y,c}, glow {blur}, grad, extrude {n,dx,dy,c}, box {bg}.
const base = { kind: "dynamic", font: "mont", weight: 800, italic: false, upper: false, track: 0, size: 1, text: "#ffffff", accent: "#ffe600",
  dim: null, hl: "color", reveal: "all", wordAnim: "none", fx: null, letters: null, lineAnim: "fade",
  stroke: { w: 0.16, c: "#000000" }, shadow: null, glow: null, grad: false, extrude: null, box: null, freeze: null };
const T = (o) => ({ ...base, ...o });

// Stacked layout: keywords big, small words smaller, one row per run of the same kind.
const S = (o) => T({
  cat: "Stacked", layout: "stack", reveal: "word", wordAnim: "pop", hl: "none", lineAnim: "none", stroke: null, ...o,
  stack: {
    bigFont: "anton", bigWeight: 400, bigItalic: false, bigUpper: true, bigSize: 1.5, bigColor: "accent", bigColor2: null, bigTrack: 0,
    bigStroke: { w: 0.1, c: "#000000" }, bigGlow: null, bigShadow: null, bigPill: false, bigGrad: false, bigExtrude: null, bigAnim: null,
    smallFont: "mont", smallWeight: 800, smallItalic: false, smallUpper: false, smallSize: 0.8, smallColor: "#ffffff", smallAnim: null,
    smallStroke: { w: 0.14, c: "#000000" }, tilt: 0, slant: 0, align: "center", ...(o.stack || {}),
  },
});
// Behind subject: needs the person mask (see subject.js).
const B = (o) => T({
  cat: "Behind subject", layout: "behind", needsMask: true, front: "pulse", frontScale: 0.78, ...o,
  behind: { font: "anton", weight: 400, upper: true, anchorY: 0.4, maxW: 0.9, maxH: 0.3, fillAlpha: 1, strokeW: 0, glow: null, shadow: false,
    track: 0, curve: null, curveR: 0.6, extrude: null, echo: 0, anim: "pop", ...(o.behind || {}) },
});

export const TEMPLATES = [
  // --- Classic (not animated) ---
  { id: "classic-outline", kind: "classic", look: "outline", name: "White, black edge", cat: "Classic" },
  { id: "classic-yellow", kind: "classic", look: "yellow", name: "Yellow", cat: "Classic" },
  { id: "classic-box", kind: "classic", look: "box", name: "Black box", cat: "Classic" },
  { id: "classic-bubble", kind: "classic", look: "bubble", name: "Chat bubble", cat: "Classic" },

  // --- Highlight: the spoken word is marked ---
  T({ id: "pulse", name: "Pulse", cat: "Highlight", hl: "scale", accent: "#ffe600" }),
  T({ id: "karaoke", name: "Karaoke", cat: "Highlight", font: "poppins", dim: 0.42, accent: "#42d3c8" }),
  T({ id: "karaokefill", name: "Fill", cat: "Highlight", font: "poppins", hl: "fill", accent: "#42d3c8", stroke: { w: 0.14, c: "#000000" }, freeze: 1.95 }),
  T({ id: "highlighter", name: "Highlighter", cat: "Highlight", hl: "pill", accent: "#ffd23f", stroke: { w: 0.1, c: "#000000" }, pill: { text: "#111111", r: 0.24 } }),
  T({ id: "swipe", name: "Swipe", cat: "Highlight", hl: "swipe", accent: "#ffd23f", stroke: { w: 0.1, c: "#000000" }, pill: { text: "#111111", r: 0.2 }, freeze: 1.95 }),
  T({ id: "circle", name: "Circle", cat: "Highlight", font: "marker", weight: 400, size: 1.08, hl: "circle", accent: "#ff4d4d", stroke: { w: 0.12, c: "#000000" }, freeze: 1.95 }),
  T({ id: "underline", name: "Underline", cat: "Highlight", font: "poppins", hl: "underline", accent: "#ffe600" }),
  T({ id: "slidein", name: "Slide In", cat: "Highlight", font: "mont", reveal: "word", wordAnim: "slide", accent: "#42d3c8" }),
  T({ id: "typewriter", name: "Typewriter", cat: "Highlight", font: "mono", weight: 700, size: 0.9, reveal: "word", wordAnim: "rise", accent: "#7cffb2", stroke: null,
    box: { bg: "rgba(0,0,0,0.74)" } }),

  // --- Motion: words arrive with movement ---
  T({ id: "dropin", name: "Drop In", cat: "Motion", font: "anton", weight: 400, upper: true, size: 1.1, reveal: "word", wordAnim: "drop", accent: "#ffe600",
    stroke: { w: 0.1, c: "#000000" }, shadow: { x: 0.05, y: 0.06, c: "#000000" } }),
  T({ id: "zoompunch", name: "Zoom Punch", cat: "Motion", font: "bangers", weight: 400, upper: true, size: 1.2, reveal: "word", wordAnim: "zoom", accent: "#ff5a36", stroke: { w: 0.16, c: "#000000" } }),
  T({ id: "flip", name: "Flip", cat: "Motion", font: "mont", weight: 900, upper: true, reveal: "word", wordAnim: "flip", accent: "#7cffb2" }),
  T({ id: "spin", name: "Spin", cat: "Motion", font: "bangers", weight: 400, upper: true, size: 1.15, reveal: "word", wordAnim: "spin", accent: "#22d3ee", stroke: { w: 0.16, c: "#000000" } }),
  T({ id: "blurin", name: "Blur In", cat: "Motion", font: "playfairUp", weight: 700, size: 1.1, reveal: "word", wordAnim: "blur", accent: "#f5d28a", stroke: { w: 0.08, c: "#000000" } }),
  T({ id: "elastic", name: "Elastic", cat: "Motion", font: "mont", weight: 800, reveal: "word", wordAnim: "elastic", accent: "#a3e635" }),
  T({ id: "letterpop", name: "Letter Pop", cat: "Motion", font: "poppins", reveal: "word", letters: "pop", accent: "#ffe600" }),
  T({ id: "shake", name: "Shake", cat: "Motion", font: "anton", weight: 400, upper: true, size: 1.1, fx: "shake", accent: "#ff3b3b", stroke: { w: 0.1, c: "#000000" } }),
  T({ id: "glitch", name: "Glitch", cat: "Motion", font: "bebas", weight: 400, upper: true, size: 1.25, fx: "glitch", hl: "none", accent: "#ffffff", stroke: null }),
  T({ id: "flicker", name: "Flicker", cat: "Motion", font: "bebas", weight: 400, upper: true, size: 1.25, fx: "flicker", accent: "#ff3df0", stroke: null, glow: { blur: 0.45 } }),
  T({ id: "wave", name: "Wave", cat: "Motion", font: "poppins", wordAnim: "wave", accent: "#7cffb2" }),

  // --- Impact: big and loud ---
  T({ id: "popup", name: "Pop Up", cat: "Impact", font: "anton", weight: 400, upper: true, size: 1.12, reveal: "word", wordAnim: "pop", accent: "#ffe600",
    stroke: { w: 0.1, c: "#000000" }, shadow: { x: 0.05, y: 0.06, c: "#000000" } }),
  T({ id: "hardshadow", name: "Hard Shadow", cat: "Impact", font: "anton", weight: 400, upper: true, size: 1.12, lineAnim: "slide", accent: "#ffe600",
    stroke: null, shadow: { x: 0.07, y: 0.07, c: "#000000" } }),
  T({ id: "bounce", name: "Bounce", cat: "Impact", font: "bangers", weight: 400, upper: true, size: 1.2, wordAnim: "bounce", accent: "#ff4d6d", stroke: { w: 0.18, c: "#000000" } }),
  T({ id: "sunrise", name: "Sunrise", cat: "Impact", font: "mont", weight: 900, upper: true, grad: true, wordAnim: "pop", accent: "#ffd23f", stroke: { w: 0.1, c: "#2b1200" } }),
  T({ id: "extrude3d", name: "3D Pop", cat: "Impact", font: "bungee", weight: 400, upper: true, size: 0.95, reveal: "word", wordAnim: "pop", hl: "none", accent: "#ff4dd8", stroke: null,
    extrude: { n: 9, dx: 0.02, dy: 0.028, c: "accent" } }),

  // --- Glow: soft light ---
  T({ id: "neon", name: "Neon", cat: "Glow", font: "bebas", weight: 400, upper: true, size: 1.25, accent: "#22e6ff", stroke: null, glow: { blur: 0.42 } }),
  T({ id: "halo", name: "Halo", cat: "Glow", font: "poppins", hl: "scale", accent: "#a78bfa", stroke: null, glow: { blur: 0.35 }, dim: 0.55 }),

  // --- Creative ---
  T({ id: "script", name: "Script", cat: "Creative", font: "pacifico", weight: 400, size: 1.1, lineAnim: "slide", accent: "#ff8fc7", stroke: null, glow: { blur: 0.28 } }),
  T({ id: "pixel", name: "Pixel", cat: "Creative", font: "pixel", weight: 400, size: 0.62, accent: "#ff3df0", stroke: null, shadow: { x: 0.1, y: 0.1, c: "#1c0a3d" } }),
  T({ id: "editorial", name: "Editorial", cat: "Creative", font: "playfair", weight: 700, italic: true, size: 1.1, accent: "#ff6b57", stroke: { w: 0.1, c: "#000000" } }),
  T({ id: "sticker", name: "Sticker", cat: "Creative", font: "poppins", upper: true, lineAnim: "pop", hl: "pill", accent: "#ff4dd8", stroke: { w: 0.1, c: "#000000" },
    pill: { text: "#ffffff", r: 0.5 } }),
  T({ id: "rainbow", name: "Rainbow", cat: "Creative", font: "mont", weight: 900, letters: "rainbow", hl: "none", stroke: { w: 0.14, c: "#000000" } }),
  T({ id: "teletype", name: "Teletype", cat: "Creative", font: "mono", weight: 700, size: 0.9, reveal: "word", letters: "type", accent: "#7cffb2", stroke: null, box: { bg: "rgba(0,0,0,0.74)" } }),
  T({ id: "serifgold", name: "Gilded", cat: "Creative", font: "playfairUp", weight: 700, upper: true, track: 0.08, size: 1.0, accent: "#e8c36a", stroke: null,
    shadow: { x: 0.03, y: 0.04, c: "#000000" }, glow: { blur: 0.2 } }),

  // --- Stacked ---
  S({ id: "billboard", name: "Billboard", accent: "#c6ff3d" }),
  S({ id: "oriel", name: "Oriel", accent: "#e11d2e", stack: { bigSize: 1.6, bigStroke: { w: 0.12, c: "#1a0000" }, slant: -4 } }),
  S({ id: "lantern", name: "Lantern", accent: "#ffa31a", stack: { bigFont: "mont", bigWeight: 900, bigUpper: false, bigSize: 1.2, bigGrad: true, bigStroke: null, bigGlow: { blur: 0.5 },
    smallFont: "poppins", smallSize: 0.72, smallStroke: { w: 0.1, c: "#000000" } } }),
  S({ id: "oculus", name: "Oculus", accent: "#e8c36a", stack: { bigFont: "playfairUp", bigWeight: 700, bigUpper: true, bigSize: 1.15, bigTrack: 0.1, bigStroke: null,
    bigShadow: { x: 0.03, y: 0.04, c: "#000000" }, smallFont: "playfair", smallItalic: true, smallWeight: 700, smallSize: 0.7, smallStroke: null } }),
  S({ id: "retro3d", name: "Retro 3D", accent: "#ff4dd8", stack: { bigFont: "bungee", bigWeight: 400, bigSize: 1.15, bigColor: "#ffffff", bigStroke: null,
    bigExtrude: { n: 10, dx: 0.02, dy: 0.03, c: "accent" }, smallSize: 0.7 } }),
  S({ id: "zigzag", name: "Zigzag", accent: "#22e6ff", stack: { align: "zigzag", bigAnim: "slide", bigSize: 1.45 } }),
  S({ id: "duotone", name: "Duotone", accent: "#ffd23f", stack: { bigColor2: "#ffffff", bigSize: 1.55 } }),
  S({ id: "handwritten", name: "Handwritten", accent: "#ffd23f", stack: { bigFont: "pacifico", bigWeight: 400, bigUpper: false, bigSize: 1.35 } }),
  S({ id: "blush", name: "Blush", accent: "#ff8fc7", stack: { bigFont: "pacifico", bigWeight: 400, bigUpper: false, bigSize: 1.3, bigStroke: { w: 0.08, c: "#000000" }, bigGlow: { blur: 0.3 },
    smallFont: "playfair", smallItalic: true, smallWeight: 700, smallStroke: { w: 0.1, c: "#000000" }, smallSize: 0.85 } }),
  S({ id: "magazine", name: "Magazine", accent: "#ff6b57", stack: { bigFont: "playfair", bigWeight: 700, bigItalic: true, bigUpper: false, bigSize: 1.4, bigStroke: { w: 0.09, c: "#000000" },
    smallFont: "poppins", smallUpper: true, smallSize: 0.62, smallStroke: { w: 0.12, c: "#000000" } } }),
  S({ id: "outlined", name: "Outlined", accent: "#ffd23f", stack: { bigColor: "#111111", bigStroke: { w: 0.2, c: "accent" }, bigSize: 1.5 } }),
  S({ id: "tilt", name: "Tilt", accent: "#ff4d6d", stack: { bigFont: "bangers", bigWeight: 400, bigSize: 1.5, bigStroke: { w: 0.16, c: "#000000" }, tilt: 3 } }),
  S({ id: "neonstack", name: "Neon Stack", accent: "#22e6ff", stack: { bigFont: "bebas", bigWeight: 400, bigSize: 1.7, bigStroke: null, bigGlow: { blur: 0.45 },
    smallFont: "bebas", smallWeight: 400, smallUpper: true, smallSize: 0.9, smallStroke: null } }),
  S({ id: "blocks", name: "Blocks", accent: "#ffd23f", stack: { bigFont: "mont", bigWeight: 900, bigSize: 1.25, bigPill: true, bigStroke: null, smallSize: 0.75 } }),

  // --- Behind subject: the current keyword is drawn HUGE behind the person, the whole line small in front ---
  B({ id: "backdrop", name: "Backdrop", accent: "#ffe600" }),
  B({ id: "atrium", name: "Atrium", accent: "#ff3b3b", front: "pulse", behind: { font: "mont", weight: 900, curve: "up", curveR: 0.62, anchorY: 0.34, maxW: 0.8, shadow: true } }),
  B({ id: "smile", name: "Smile", accent: "#ffd23f", front: "karaoke", behind: { font: "bangers", weight: 400, curve: "down", curveR: 0.7, anchorY: 0.52, maxW: 0.8 } }),
  B({ id: "extrudewall", name: "3D Wall", accent: "#8b5cf6", front: "pulse", behind: { font: "anton", extrude: { n: 14, dx: 0.022, dy: 0.03, c: "accent" }, anchorY: 0.4 } }),
  B({ id: "echo", name: "Echo", accent: "#22e6ff", front: "karaoke", behind: { font: "anton", echo: 3, strokeW: 0.02, anchorY: 0.4 } }),
  B({ id: "zoombehind", name: "Zoom Behind", accent: "#ffffff", front: "pulse", behind: { font: "anton", anim: "zoom", shadow: true } }),
  B({ id: "dropbehind", name: "Drop Behind", accent: "#ff6b57", front: "karaoke", behind: { font: "bangers", weight: 400, anim: "drop" } }),
  B({ id: "goldbehind", name: "Gilded Behind", accent: "#e8c36a", front: "editorial", behind: { font: "playfairUp", weight: 700, track: 0.08, glow: { blur: 0.25 }, anchorY: 0.38, maxH: 0.22 } }),
  B({ id: "neonwall", name: "Neon Wall", accent: "#22e6ff", front: "karaoke", behind: { font: "bebas", weight: 400, glow: { blur: 0.35 }, anchorY: 0.36 } }),
  B({ id: "scriptbehind", name: "Script Behind", accent: "#ff8fc7", front: "pulse", behind: { font: "pacifico", weight: 400, upper: false, anchorY: 0.38, maxH: 0.24 } }),
  B({ id: "outlinebehind", name: "Outline Behind", accent: "#ffffff", front: "highlighter", behind: { fillAlpha: 0, strokeW: 0.045 } }),
  B({ id: "blockbehind", name: "Block Behind", accent: "#ffffff", front: "karaoke", behind: { font: "mont", weight: 900, shadow: true, anchorY: 0.4 } }),
];
export const CATEGORIES = ["Classic", "Highlight", "Motion", "Impact", "Glow", "Creative", "Stacked", "Behind subject"];
export const getTemplate = (id) => TEMPLATES.find((t) => t.id === id) || TEMPLATES[0];
export const isAnimated = (id) => getTemplate(id).kind === "dynamic";
/** Behind-subject templates need the person cut out of every frame. */
export const isBehind = (id) => getTemplate(id).layout === "behind";

/** Colour variants (they change the highlight colour of animated templates). */
export const VARIANTS = [
  { value: "auto", name: "Original", dot: null },
  { value: "#22d3ee", name: "Cyan", dot: "#22d3ee" },
  { value: "#a78bfa", name: "Violet", dot: "#a78bfa" },
  { value: "#a3e635", name: "Lime", dot: "#a3e635" },
  { value: "#fb7185", name: "Rose", dot: "#fb7185" },
  { value: "#fbbf24", name: "Gold", dot: "#fbbf24" },
];

// ---------- words with times ----------
/**
 * Turn a subtitle line into what the engine draws: the text of one language split into words,
 * each with a start and end time. Uses Whisper's word timing when the word count matches,
 * otherwise spreads the line's time over the words by their length.
 */
export function prepareLine(l, field) {
  const text = (l[field] || "").trim();
  const ws = text.split(/\s+/).filter(Boolean);
  const n = ws.length, dur = Math.max(0.1, l.end - l.start);
  let starts;
  if (Array.isArray(l.wf) && l.wf.length === n) starts = l.wf;
  else {
    const weights = ws.map((w) => w.length + 1.5), total = weights.reduce((a, b) => a + b, 0) || 1;
    let acc = 0;
    starts = weights.map((x) => { const s = acc / total; acc += x; return s; });
  }
  return {
    start: l.start, end: l.end, text,
    words: ws.map((t, i) => ({ t, s: l.start + starts[i] * dur, e: l.start + (i + 1 < n ? starts[i + 1] : 1) * dur })),
  };
}

/** A short example phrase with timings, for template thumbnails. */
export function sampleLine(urdu) {
  const ws = urdu ? ["آج", "میں", "بادشاہی", "مسجد", "گھومنے", "آیا"] : ["aaj", "main", "Badshahi", "Masjid", "ghoomne", "aaya"];
  const st = [0, 0.45, 0.9, 1.5, 2.1, 2.7, 3.2];
  return { start: 0, end: 3.2, text: ws.join(" "), words: ws.map((t, i) => ({ t, s: st[i], e: st[i + 1] })) };
}
export const SAMPLE_LOOP = 3.8, SAMPLE_FREEZE = 2.8;

// ---------- drawing ----------
/**
 * @param line   {start,end,text,words:[{t,s,e}]} from prepareLine()
 * @param t      time in seconds (same clock as the line times)
 * @param style  {template, accent, color, size, bottom, urduFont, look, font, bold, italic, behindY}
 * @param fg     optional function(ctx) that paints the person cut-out (for "behind subject" templates)
 */
export function drawCaption(ctx, W, H, line, t, style, fg) {
  if (!line || !line.text) return;
  if (!line.words) line = prepareLine({ start: line.start, end: line.end, text: line.text }, "text");
  const tpl = getTemplate(style.template);
  if (tpl.kind === "classic") { drawSubtitle(ctx, W, H, line.text, { ...style, look: tpl.look }); return; }
  if (tpl.layout === "behind") {
    drawBehindLayer(ctx, W, H, line, t, style, tpl, !!fg);        // 1. big keyword
    if (fg) fg(ctx);                                               // 2. the person, in front of it
    const front = getTemplate(tpl.front);                          // 3. the small caption, in front of everything
    drawDynamic(ctx, W, H, line, t, { ...style, size: (style.size ?? 5.5) * tpl.frontScale, color: "auto" }, front);
  } else if (tpl.layout === "stack") drawStack(ctx, W, H, line, t, style, tpl);
  else drawDynamic(ctx, W, H, line, t, style, tpl);
}

function drawDynamic(ctx, W, H, line, t, style, tpl) {
  const ur = isUrdu(line.text);
  const uf = URDU_FONTS[style.urduFont] || URDU_FONTS.nastaliq;
  const accent = HEX.test(style.accent) ? style.accent : tpl.accent;
  const baseCol = HEX.test(style.color) ? style.color : tpl.text;
  const size = style.size ?? 5.5, bottom = style.bottom ?? 14;
  const fs = Math.max(10, Math.round(Math.min(W, H) * size / 100 * tpl.size * (ur ? uf.scale : 1)));

  ctx.save();
  setFont(ctx, tpl.letters ? { ...tpl, track: 0 } : tpl, fs, ur, uf);
  ctx.direction = ur ? "rtl" : "ltr";
  ctx.textAlign = "left"; ctx.textBaseline = "alphabetic"; ctx.lineJoin = "round"; ctx.miterLimit = 2;

  const words = line.words.map((w) => { const tx = tpl.upper && !ur ? w.t.toUpperCase() : w.t; return { ...w, t: tx, w: ctx.measureText(tx).width }; });
  const space = Math.max(ctx.measureText(" ").width, fs * 0.26) * (tpl.hl === "scale" || tpl.hl === "circle" ? 1.7 : 1.2);   // room for words that grow

  // wrap into rows
  const maxW = W * 0.9, rows = [];
  let cur = [], curW = 0;
  for (const w of words) {
    const add = (cur.length ? space : 0) + w.w;
    if (cur.length && curW + add > maxW) { rows.push({ ws: cur, w: curW }); cur = [w]; curW = w.w; }
    else { cur.push(w); curW += add; }
  }
  if (cur.length) rows.push({ ws: cur, w: curW });

  const lineH = fs * (ur ? uf.lh : 1.2);
  const boxPad = tpl.box ? fs * 0.4 : 0;
  const blockH = rows.length * lineH + boxPad * 2;
  const top = Math.max(0, H * (1 - bottom / 100) - blockH);
  const cx = W / 2, cyBlock = top + blockH / 2;

  // whole-line entrance / exit
  const since = t - line.start, until = line.end - t;
  let alpha = 1, dy = 0, sc = 1;
  if (tpl.lineAnim === "fade") alpha = clamp(since / 0.18);
  else if (tpl.lineAnim === "slide") { const p = easeOutCubic(clamp(since / 0.24)); alpha = p; dy = (1 - p) * fs * 0.8; }
  else if (tpl.lineAnim === "pop") { const p = easeOutBack(clamp(since / 0.28)); sc = 0.6 + 0.4 * p; alpha = clamp(since / 0.1); }
  alpha *= clamp(until / 0.12);
  ctx.globalAlpha = alpha;
  ctx.translate(cx, cyBlock + dy); ctx.scale(sc, sc); ctx.translate(-cx, -cyBlock);

  if (tpl.box) {
    const bw = Math.max(...rows.map((r) => r.w)) + boxPad * 2;
    ctx.fillStyle = tpl.box.bg;
    roundRectPath(ctx, cx - bw / 2, top, bw, blockH, fs * 0.3); ctx.fill();
  }

  rows.forEach((row, ri) => {
    const baseline = top + boxPad + ri * lineH + (ur ? lineH * uf.base : fs * 0.88);
    let acc = 0;
    for (const w of row.ws) {
      const x = ur ? cx + row.w / 2 - acc - w.w : cx - row.w / 2 + acc;
      acc += w.w + space;
      drawWord(ctx, w, x, baseline, fs, t, tpl, accent, baseCol, words.indexOf(w));
    }
  });
  ctx.restore();
}

/** Draw one character at a time (for letter effects). Not used for right-to-left Urdu, which must stay joined. */
function drawLetters(ctx, w, x, y, fs, t, tpl, accent, baseCol, idx) {
  const since = t - w.s, active = t >= w.s && t < w.e;
  if (tpl.reveal === "word" && t < w.s) return;
  [...w.t].forEach((ch, i) => {
    const lx = x + ctx.measureText(w.t.slice(0, i)).width, cw = ctx.measureText(ch).width;
    const ls = since - i * 0.03;
    let sc = 1, dy = 0, a = 1, col = baseCol;
    if (tpl.letters === "pop") { if (ls < 0) return; sc = 0.3 + 0.7 * easeOutBack(clamp(ls / 0.2)); a = clamp(ls / 0.05); if (active) col = accent; }
    else if (tpl.letters === "type") { if (ls < 0) return; if (active) col = accent; }
    else if (tpl.letters === "wave") { dy = Math.sin(t * 8 + i * 0.7) * fs * 0.1; if (active) col = accent; }
    else if (tpl.letters === "rainbow") col = `hsl(${Math.round((t * 140 + i * 38 + idx * 22) % 360)},95%,62%)`;
    const cx = lx + cw / 2, cy = y - fs * 0.3;
    ctx.save();
    ctx.globalAlpha *= a;
    ctx.translate(cx, cy + dy); ctx.scale(sc, sc); ctx.translate(-cx, -cy);
    if (tpl.shadow) { ctx.fillStyle = tpl.shadow.c; ctx.fillText(ch, lx + fs * tpl.shadow.x, y + fs * tpl.shadow.y); }
    if (tpl.stroke) { ctx.lineWidth = fs * tpl.stroke.w; ctx.strokeStyle = tpl.stroke.c; ctx.strokeText(ch, lx, y); }
    ctx.fillStyle = col; ctx.fillText(ch, lx, y);
    ctx.restore();
  });
}

function drawWord(ctx, w, x, y, fs, t, tpl, accent, baseCol, idx = 0) {
  const upcoming = t < w.s, active = t >= w.s && t < w.e, done = t >= w.e;
  if (tpl.reveal === "word" && upcoming) return;
  const rtl = ctx.direction === "rtl";
  if (tpl.letters && !rtl) { drawLetters(ctx, w, x, y, fs, t, tpl, accent, baseCol, idx); return; }

  const since = t - w.s;
  const pr = clamp((t - w.s) / Math.max(0.05, w.e - w.s));         // how far through the word we are (0..1)
  const A = tpl.wordAnim;
  let sc = 1, scx = 1, dx = 0, dy = 0, rot = 0, a = 1, blur = 0;
  if (!upcoming) {
    if (A === "pop") { sc = 0.55 + 0.45 * easeOutBack(clamp(since / 0.22)); a = clamp(since / 0.08); }
    else if (A === "rise") { const p = easeOutCubic(clamp(since / 0.2)); dy = (1 - p) * fs * 0.5; a = p; }
    else if (A === "bounce" && active) { const p = clamp(since / 0.3); dy = -fs * 0.2 * Math.sin(Math.PI * p); sc = 1 + 0.1 * Math.sin(Math.PI * p); }
    else if (A === "slide") { const p = easeOutCubic(clamp(since / 0.2)); dx = (1 - p) * fs * 0.9 * (rtl ? 1 : -1); a = p; }
    else if (A === "drop") { dy = -(1 - easeOutBounce(clamp(since / 0.5))) * fs * 2.4; a = clamp(since / 0.05); }
    else if (A === "zoom") { const p = easeOutCubic(clamp(since / 0.22)); sc = 2.4 - 1.4 * p; a = clamp(since / 0.06); }
    else if (A === "flip") { scx = Math.max(0.02, easeOutBack(clamp(since / 0.32))); a = clamp(since / 0.04); }
    else if (A === "spin") { const p = easeOutBack(clamp(since / 0.35)); rot = (1 - p) * -1.1; sc = 0.4 + 0.6 * p; a = clamp(since / 0.05); }
    else if (A === "blur") { const p = easeOutCubic(clamp(since / 0.3)); blur = (1 - p) * fs * 0.22; a = p; sc = 1.08 - 0.08 * p; }
    else if (A === "elastic") { sc = 1 - 0.65 * Math.exp(-7 * since) * Math.cos(20 * since); a = clamp(since / 0.04); }
  }
  if (A === "wave") dy = Math.sin(t * 7 + idx * 0.8) * fs * 0.07;                   // every word bobs in turn
  if (tpl.fx === "shake" && active) { dx += Math.sin(t * 70 + idx) * fs * 0.03; dy += Math.cos(t * 61 + idx) * fs * 0.025; }
  if (tpl.fx === "flicker" && Math.sin(t * 53 + idx * 2.3) + Math.sin(t * 19 + idx) > 1.55) a *= 0.25;
  if (tpl.hl === "scale" && active) sc *= 1 + 0.1 * easeOutCubic(clamp(since / 0.12));
  if (upcoming && tpl.dim != null) a *= tpl.dim;

  const pillOn = !!tpl.pillAlways || (tpl.hl === "pill" && active);
  const swipeOn = tpl.hl === "swipe" && active;
  let fill = baseCol;
  if (active && (tpl.hl === "color" || tpl.hl === "scale")) fill = accent;
  if (pillOn || swipeOn) fill = tpl.pill.text;
  if (tpl.grad) {
    const g = ctx.createLinearGradient(0, y - fs * 0.85, 0, y + fs * 0.15);
    g.addColorStop(0, active ? "#ffffff" : accent); g.addColorStop(1, active ? accent : mixWithBlack(accent, 0.22));
    fill = g;
  }

  const wcx = x + w.w / 2, wcy = y - fs * 0.3;
  ctx.save();
  ctx.globalAlpha *= a;
  ctx.translate(wcx + dx, wcy + dy); if (rot) ctx.rotate(rot); ctx.scale(sc * scx, sc); ctx.translate(-wcx, -wcy);
  if (blur > 0.1) ctx.filter = `blur(${blur.toFixed(1)}px)`;

  if (pillOn) {
    const padX = fs * 0.22, h = fs * 1.02;
    ctx.fillStyle = accent;
    roundRectPath(ctx, x - padX, y - fs * 0.86, w.w + padX * 2, h, h * (tpl.pill.r ?? 0.24));
    ctx.fill();
  }
  if (swipeOn) {                                                                    // a marker stroke grows across the word
    const padX = fs * 0.2, h = fs * 1.02, full = w.w + padX * 2;
    const wd = full * easeOutCubic(clamp(since / Math.max(0.12, (w.e - w.s) * 0.8)));
    ctx.fillStyle = accent;
    roundRectPath(ctx, rtl ? x + w.w + padX - wd : x - padX, y - fs * 0.86, wd, h, h * (tpl.pill.r ?? 0.2));
    ctx.fill();
  }
  if (tpl.extrude) {                                                                // 3D: stacked copies, back to front
    ctx.fillStyle = extrudeColor(tpl.extrude, accent);
    for (let i = tpl.extrude.n; i >= 1; i--) ctx.fillText(w.t, x + fs * tpl.extrude.dx * i, y + fs * tpl.extrude.dy * i);
  }
  if (tpl.shadow) { ctx.fillStyle = tpl.shadow.c; ctx.fillText(w.t, x + fs * tpl.shadow.x, y + fs * tpl.shadow.y); }
  if (tpl.fx === "glitch" && active) {                                              // colour-split copies that jitter
    const ox = Math.sin(t * 61) * fs * 0.05, oy = Math.cos(t * 43) * fs * 0.02;
    ctx.globalAlpha *= 0.85;
    ctx.fillStyle = "#ff2d55"; ctx.fillText(w.t, x - ox, y - oy);
    ctx.fillStyle = "#00e5ff"; ctx.fillText(w.t, x + ox, y + oy);
    ctx.globalAlpha /= 0.85;
  }
  if (tpl.stroke && !pillOn && !swipeOn) {
    ctx.lineWidth = fs * tpl.stroke.w; ctx.strokeStyle = tpl.stroke.c; ctx.strokeText(w.t, x, y);
  }
  if (tpl.glow) {
    ctx.shadowColor = active ? accent : "rgba(255,255,255,0.7)";
    ctx.shadowBlur = fs * tpl.glow.blur * (active ? 1 : 0.6);
  }
  ctx.fillStyle = fill;
  ctx.fillText(w.t, x, y);
  ctx.shadowBlur = 0;
  if (tpl.hl === "fill" && !upcoming) {                                             // karaoke: the colour sweeps across the word
    const cw = (w.w + fs * 0.2) * (done ? 1 : pr);
    ctx.save();
    ctx.beginPath();
    ctx.rect(rtl ? x + w.w + fs * 0.1 - cw : x - fs * 0.1, y - fs * 1.1, cw, fs * 1.6);
    ctx.clip();
    ctx.fillStyle = accent; ctx.fillText(w.t, x, y);
    ctx.restore();
  }
  if (tpl.hl === "underline" && active) {
    const uw = w.w * easeOutCubic(clamp(since / 0.15));
    ctx.fillStyle = accent;
    ctx.fillRect(rtl ? x + w.w - uw : x, y + fs * 0.12, uw, Math.max(2, fs * 0.09));
  }
  if (tpl.hl === "circle" && active) {                                              // a hand-drawn ring is drawn around the word
    const p = easeOutCubic(clamp(since / 0.3));
    const ccx = x + w.w / 2, ccy = y - fs * 0.32, rx = w.w / 2 + fs * 0.3, ry = fs * 0.62, a0 = -Math.PI * 0.62, span = Math.PI * 2.15 * p;
    ctx.beginPath();
    for (let k = 0; k <= 48; k++) {
      const th = a0 + (span * k) / 48, wob = 1 + 0.025 * Math.sin(th * 3 + 1);
      const px = ccx + Math.cos(th) * rx * wob, py = ccy + Math.sin(th) * ry * wob;
      if (k) ctx.lineTo(px, py); else ctx.moveTo(px, py);
    }
    ctx.lineWidth = fs * 0.07; ctx.strokeStyle = accent; ctx.lineCap = "round"; ctx.stroke();
  }
  ctx.restore();
}

// ---------- stacked layout ----------
const STOP_ROMAN = new Set(("main mein hai hain ho hoon tha thi the ka ki ke ko se par pe per aur bhi to yeh ye woh wo is us un in na nahi nai jo ek kya kar kr ya " +
  "hum aap tum mai maine mujhe tera mera meri apna apni apne ab tab jab").split(" "));
const STOP_URDU = new Set("میں ہے ہیں ہو ہوں تھا تھی تھے کا کی کے کو سے پر اور بھی تو یہ وہ اس ان نہ نہیں جو ایک کیا کر یا ہم آپ تم میرا میری اپنا اپنی اپنے اب تب جب".split(" "));

/** true = a keyword (drawn big), false = a small filler word. At least one word is always big. */
function classify(words, ur) {
  const big = words.map((w) => {
    const k = ur ? w.t.replace(/[^؀-ۿ]/g, "") : w.t.toLowerCase().replace(/[^a-z0-9]/g, "");
    return k.length > 2 && !(ur ? STOP_URDU : STOP_ROMAN).has(k);
  });
  if (!big.some(Boolean) && words.length) { let bi = 0; words.forEach((w, i) => { if (w.t.length > words[bi].t.length) bi = i; }); big[bi] = true; }
  return big;
}

function drawStack(ctx, W, H, line, t, style, tpl) {
  const st = tpl.stack;
  const ur = isUrdu(line.text);
  const uf = URDU_FONTS[style.urduFont] || URDU_FONTS.nastaliq;
  const accent = HEX.test(style.accent) ? style.accent : tpl.accent;
  const resolve = (c) => (c === "accent" ? accent : c);
  const fs0 = Math.round(Math.min(W, H) * (style.size ?? 5.5) / 100 * (ur ? uf.scale : 1));
  const bottom = style.bottom ?? 14;

  const roleT = {
    big: { ...tpl, font: st.bigFont, weight: st.bigWeight, italic: st.bigItalic, upper: st.bigUpper, track: st.bigTrack, hl: "none", grad: st.bigGrad, glow: st.bigGlow, shadow: st.bigShadow,
      stroke: st.bigStroke ? { w: st.bigStroke.w, c: resolve(st.bigStroke.c) } : null, pillAlways: st.bigPill, pill: { text: "#111111", r: 0.22 },
      extrude: st.bigExtrude, wordAnim: st.bigAnim || tpl.wordAnim },
    small: { ...tpl, font: st.smallFont, weight: st.smallWeight, italic: st.smallItalic, upper: st.smallUpper, track: 0, hl: "none", grad: false, glow: null, shadow: null,
      stroke: st.smallStroke, pillAlways: false, extrude: null, wordAnim: st.smallAnim || tpl.wordAnim },
  };
  const fill = { big: resolve(st.bigColor), small: HEX.test(style.color) ? style.color : st.smallColor };
  const isBig = classify(line.words, ur);

  ctx.save();
  ctx.direction = ur ? "rtl" : "ltr";
  ctx.textAlign = "left"; ctx.textBaseline = "alphabetic"; ctx.lineJoin = "round"; ctx.miterLimit = 2;

  // lay the words out in rows (a row = a run of words of the same kind), at size factor k
  const layout = (k) => {
    const rows = []; let cur = null;
    line.words.forEach((w, i) => {
      const role = isBig[i] ? "big" : "small", rt = roleT[role];
      const fs = Math.max(8, Math.round(fs0 * (role === "big" ? st.bigSize : st.smallSize) * k));
      setFont(ctx, rt, fs, ur, uf);
      const tx = rt.upper && !ur ? w.t.toUpperCase() : w.t;
      const ww = ctx.measureText(tx).width, sp = Math.max(ctx.measureText(" ").width, fs * 0.26) * 1.2;
      if (!cur || cur.role !== role || cur.w + sp + ww > W * 0.9) { cur = { role, fs, ws: [], w: 0, sp }; rows.push(cur); }
      cur.w += (cur.ws.length ? sp : 0) + ww;
      cur.ws.push({ ...w, t: tx, w: ww, i });
    });
    rows.forEach((r) => { r.h = r.fs * (ur ? uf.lh * 0.92 : 1.12); });
    return { rows, h: rows.reduce((a, r) => a + r.h, 0) };
  };
  let L = layout(1);
  if (L.h > H * 0.46) L = layout(Math.max(0.5, (H * 0.46) / L.h));      // keep tall stacks inside the picture

  const cx = W / 2, top = Math.max(0, H * (1 - bottom / 100) - L.h), margin = W * 0.06;
  ctx.globalAlpha = clamp((line.end - t) / 0.12);
  let y = top, n = 0, bigN = 0;
  L.rows.forEach((row, ri) => {
    const rt = roleT[row.role];
    setFont(ctx, rt, row.fs, ur, uf);
    const baseline = y + (ur ? row.h * uf.base : row.fs * 0.88);
    // where the row sits: centred, or zigzag (left, right, left…)
    let left = cx - row.w / 2;
    if (st.align === "zigzag") left = ri % 2 === 0 ? margin : W - margin - row.w;
    ctx.save();
    const deg = (st.slant || 0) + (st.tilt ? st.tilt * (ri % 2 ? -1 : 1) : 0);
    if (deg) {
      const ang = (deg * Math.PI) / 180, rcx = left + row.w / 2, rcy = y + row.h / 2;
      ctx.translate(rcx, rcy); ctx.rotate(ang); ctx.translate(-rcx, -rcy);
    }
    let acc = 0;
    for (const w of row.ws) {
      const x = ur ? left + row.w - acc - w.w : left + acc;
      acc += w.w + row.sp;
      let col = fill[row.role];
      if (row.role === "big") { if (st.bigColor2 && bigN % 2) col = resolve(st.bigColor2); bigN++; }
      drawWord(ctx, w, x, baseline, row.fs, t, rt, accent, col, n++);
    }
    ctx.restore();
    y += row.h;
  });
  ctx.restore();
}

// ---------- behind-subject layer ----------
/** Paint a piece of big text centred at (x, y): echo, 3D, shadow, outline, glow, fill. */
function paintBehindText(ctx, text, x, y, fs, b, accent) {
  if (b.echo) {                                                      // ripples: outline copies that grow and fade
    for (let k = b.echo; k >= 1; k--) {
      ctx.save();
      ctx.globalAlpha *= 0.55 / k;
      ctx.translate(x, y - fs * 0.3); ctx.scale(1 + 0.09 * k, 1 + 0.09 * k); ctx.translate(-x, -(y - fs * 0.3));
      ctx.lineWidth = Math.max(2, fs * 0.02); ctx.strokeStyle = accent; ctx.strokeText(text, x, y);
      ctx.restore();
    }
  }
  if (b.extrude) {
    ctx.fillStyle = extrudeColor(b.extrude, accent);
    for (let i = b.extrude.n; i >= 1; i--) ctx.fillText(text, x + fs * b.extrude.dx * i, y + fs * b.extrude.dy * i);
  }
  if (b.shadow) { ctx.fillStyle = "rgba(0,0,0,0.45)"; ctx.fillText(text, x + fs * 0.03, y + fs * 0.04); }
  if (b.strokeW) { ctx.lineWidth = fs * b.strokeW; ctx.strokeStyle = accent; ctx.strokeText(text, x, y); }
  if (b.glow) { ctx.shadowColor = accent; ctx.shadowBlur = fs * b.glow.blur; }
  if (b.fillAlpha > 0) {
    ctx.save(); ctx.globalAlpha *= b.fillAlpha; ctx.fillStyle = accent; ctx.fillText(text, x, y); ctx.restore();
  }
  ctx.shadowBlur = 0;
}

function drawBehindLayer(ctx, W, H, line, t, style, tpl, masked) {
  const b = tpl.behind;
  const ur = isUrdu(line.text);
  const uf = URDU_FONTS[style.urduFont] || URDU_FONTS.nastaliq;
  const accent = HEX.test(style.accent) ? style.accent : tpl.accent;
  const big = classify(line.words, ur);
  let k = -1;
  line.words.forEach((w, i) => { if (big[i] && w.s <= t) k = i; });      // the latest keyword spoken so far
  if (k < 0) return;
  const w = line.words[k];
  const text = b.upper && !ur ? w.t.toUpperCase() : w.t;

  ctx.save();
  ctx.direction = ur ? "rtl" : "ltr";
  setFont(ctx, { font: b.font, weight: b.weight, italic: false, track: b.track }, 100, ur, uf);
  const ref = ctx.measureText(text).width || 100;
  const fs = Math.max(24, Math.min((100 * W * b.maxW) / ref, H * b.maxH));     // as wide as the picture allows
  setFont(ctx, { font: b.font, weight: b.weight, italic: false, track: b.track }, fs, ur, uf);
  ctx.textAlign = "center"; ctx.textBaseline = "alphabetic"; ctx.lineJoin = "round";

  // entrance animation
  const since = t - w.s, A = b.anim || "pop";
  let sc = 1, dx = 0, dy = 0, a = clamp(since / 0.08);
  if (A === "pop") sc = 0.7 + 0.3 * easeOutBack(clamp(since / 0.28));
  else if (A === "zoom") { sc = 2.2 - 1.2 * easeOutCubic(clamp(since / 0.25)); a = clamp(since / 0.06); }
  else if (A === "drop") dy = -(1 - easeOutBounce(clamp(since / 0.5))) * H * 0.5;
  else if (A === "slide") dx = -(1 - easeOutCubic(clamp(since / 0.3))) * W * 0.8;
  else if (A === "fade") a = clamp(since / 0.25);
  ctx.globalAlpha = a * clamp((line.end - t) / 0.12) * (masked ? 1 : 0.55);     // faint until the person mask is ready

  const ay = Number.isFinite(style.behindY) ? style.behindY / 100 : b.anchorY;       // the "Big word height" slider
  const cx = W / 2 + dx, cy = H * ay + dy + fs * (ur ? 0.1 : 0.34);
  ctx.translate(cx, cy); ctx.scale(sc, sc); ctx.translate(-cx, -cy);

  if (b.curve && !ur) {                                              // text along an arc, letter by letter
    const R = W * b.curveR, up = b.curve === "up";
    const chars = [...text], total = ctx.measureText(text).width;
    let acc = 0;
    chars.forEach((ch) => {
      const cw = ctx.measureText(ch).width + (b.track || 0) * fs;
      const phi = (acc + cw / 2 - total / 2) / R;
      acc += cw;
      ctx.save();
      if (up) { ctx.translate(cx + R * Math.sin(phi), cy + R - R * Math.cos(phi)); ctx.rotate(phi); }
      else { ctx.translate(cx + R * Math.sin(phi), cy - R + R * Math.cos(phi)); ctx.rotate(-phi); }
      paintBehindText(ctx, ch, 0, 0, fs, b, accent);
      ctx.restore();
    });
  } else paintBehindText(ctx, text, cx, cy, fs, b, accent);
  ctx.restore();
}
