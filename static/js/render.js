// ONE drawing routine for subtitles. The preview overlay and the MP4 export both call
// drawSubtitle(), so what you see in the preview is what gets burned into the video.

export const LOOKS = {
  outline: "White, black edge",
  yellow: "Yellow",
  box: "Black box",
  bubble: "Chat bubble",
};
export const DEFAULT_STYLE = { look: "outline", size: 5.5, bottom: 14, color: "auto", font: "modern", bold: true, italic: false, urduFont: "nastaliq" };

// Writing styles for Urdu script (right to left). `lh` = line height, `scale` = size correction versus Latin text.
export const URDU_FONTS = {
  nastaliq: { name: "Nastaliq", stack: '"Noto Nastaliq Urdu", "Jameel Noori Nastaleeq", "Urdu Typesetting", "Noto Naskh Arabic", "Segoe UI", Tahoma, sans-serif', lh: 1.95, scale: 1.2, base: 0.74 },
  naskh:    { name: "Naskh",    stack: '"Noto Naskh Arabic", "Segoe UI", "Geeza Pro", Tahoma, Arial, sans-serif', lh: 1.5, scale: 1.1, base: 0.78 },
};
/** True when the text contains Urdu / Arabic-script letters. */
export const isUrdu = (t) => /[\u0600-\u06FF\u0750-\u077F\uFB50-\uFDFF\uFE70-\uFEFF]/.test(t || "");

// Writing styles. These are font stacks (each falls back to what your computer has), so no download is needed.
export const FONTS = {
  modern:      { name: "Modern",      stack: '"Segoe UI", "Helvetica Neue", Roboto, Arial, sans-serif' },
  bold:        { name: "Heavy",       stack: 'Impact, "Arial Black", "Haettenschweiler", "Helvetica Neue", sans-serif' },
  rounded:     { name: "Rounded",     stack: '"Trebuchet MS", "Varela Round", "Arial Rounded MT Bold", Verdana, sans-serif' },
  serif:       { name: "Classic",     stack: 'Georgia, "Times New Roman", Times, serif' },
  handwriting: { name: "Handwriting", stack: '"Segoe Print", "Bradley Hand", "Comic Sans MS", "Comic Neue", cursive' },
  typewriter:  { name: "Typewriter",  stack: '"Courier New", Courier, "Lucida Console", monospace' },
};

// Text colors. "auto" means the colour that belongs to the chosen look.
export const COLORS = [
  { value: "auto", name: "Auto" },
  { value: "#ffffff", name: "White" },
  { value: "#ffe600", name: "Yellow" },
  { value: "#ff9f1c", name: "Orange" },
  { value: "#ff4d4d", name: "Red" },
  { value: "#ff7ad9", name: "Pink" },
  { value: "#4cd964", name: "Green" },
  { value: "#4dd0ff", name: "Cyan" },
  { value: "#7b9cff", name: "Blue" },
  { value: "#111111", name: "Black" },
];

const HEX = /^#[0-9a-f]{6}$/i;
/** Brightness 0 (black) .. 1 (white) of a #rrggbb colour. */
function brightness(hex) {
  const c = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
  return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
}

function wrap(ctx, text, maxW) {
  const words = text.split(/\s+/).filter(Boolean);
  const lines = [];
  let cur = "";
  for (const w of words) {
    const t = cur ? cur + " " + w : w;
    if (cur && ctx.measureText(t).width > maxW) { lines.push(cur); cur = w; } else cur = t;
  }
  if (cur) lines.push(cur);
  return lines;
}

function roundRect(ctx, x, y, w, h, r, append = false) {
  r = Math.min(r, w / 2, h / 2);
  if (!append) ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

/**
 * Draw one subtitle on a W x H canvas context.
 * style: { look, size (% of the shorter side), bottom (% of height, gap under the text) }
 */
export function drawSubtitle(ctx, W, H, text, style) {
  text = (text || "").trim();
  if (!text) return;
  const s = { ...DEFAULT_STYLE, ...style };
  const ur = isUrdu(text);
  const uf = URDU_FONTS[s.urduFont] || URDU_FONTS.nastaliq;
  const family = ur ? uf.stack : (FONTS[s.font] || FONTS.modern).stack;
  const autoColor = s.look === "yellow" ? "#ffe600" : s.look === "bubble" ? "#111111" : "#ffffff";
  const fill = HEX.test(s.color) ? s.color : autoColor;
  const light = brightness(fill) > 0.55;            // light text needs a dark edge/box, dark text a light one
  const fs = Math.max(8, Math.round(Math.min(W, H) * s.size / 100 * (ur ? uf.scale : 1)));
  const boxed = s.look === "box" || s.look === "bubble";
  const padX = boxed ? fs * 0.6 : 0;
  const padY = boxed ? fs * 0.3 : 0;
  const tail = s.look === "bubble" ? fs * 0.42 : 0;

  ctx.save();
  ctx.font = `${s.italic && !ur ? "italic " : ""}${s.bold ? 700 : 400} ${fs}px ${family}`;
  ctx.direction = ur ? "rtl" : "ltr";
  ctx.textAlign = "center";
  ctx.textBaseline = "alphabetic";
  ctx.lineJoin = "round";
  ctx.miterLimit = 2;

  const rows = wrap(ctx, text, W * 0.92 - padX * 2);
  const lineH = fs * (ur ? uf.lh : 1.2);
  const blockH = rows.length * lineH + padY * 2;
  const bottom = H * (1 - s.bottom / 100) - tail;
  const top = Math.max(0, bottom - blockH);
  const cx = W / 2;
  const widths = rows.map((r) => ctx.measureText(r).width);
  const baseline = (i) => top + padY + i * lineH + (ur ? lineH * uf.base : fs * 0.9);

  if (s.look === "box") {
    ctx.fillStyle = light ? "rgba(0,0,0,0.78)" : "rgba(255,255,255,0.88)";
    ctx.beginPath();                       // one path for all rows, so overlaps are not darker
    rows.forEach((_, i) => {
      const w = widths[i] + padX * 2;
      roundRect(ctx, cx - w / 2, top + i * lineH, w, lineH + padY * 2, fs * 0.25, true);
    });
    ctx.fill();
  } else if (s.look === "bubble") {
    const w = Math.max(...widths) + padX * 2;
    ctx.fillStyle = light ? "#1b1b1b" : "#ffffff";
    ctx.shadowColor = "rgba(0,0,0,0.35)";
    ctx.shadowBlur = fs * 0.25;
    ctx.shadowOffsetY = fs * 0.06;
    roundRect(ctx, cx - w / 2, top, w, blockH, Math.min(fs * 0.8, blockH / 2));
    ctx.fill();
    ctx.beginPath();                       // little tail under the bubble
    ctx.moveTo(cx - fs * 0.35, top + blockH - 1);
    ctx.lineTo(cx, top + blockH + tail);
    ctx.lineTo(cx + fs * 0.35, top + blockH - 1);
    ctx.closePath();
    ctx.fill();
    ctx.shadowColor = "transparent";
  }

  rows.forEach((row, i) => {
    const y = baseline(i);
    if (s.look === "outline" || s.look === "yellow") {
      ctx.lineWidth = fs * (ur ? 0.12 : 0.2);        // Urdu letters are tight, so a thinner edge
      ctx.strokeStyle = light ? "#000" : "#fff";
      ctx.strokeText(row, cx, y);
    }
    ctx.fillStyle = fill;
    ctx.fillText(row, cx, y);
  });
  ctx.restore();
}

/** The line shown at time t, or null. `lines` must be sorted by start. */
export function lineAt(lines, t) {
  for (const l of lines) if (t >= l.start && t < l.end) return l;
  return null;
}
