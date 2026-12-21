// Titles: animated graphics that sit on the video for a few seconds (numbers, lists, name tags, buttons…).
// drawTitle() is the ONE routine used by the preview, the template thumbnails and the MP4 export.
// Every template draws in a design space of about 1000 units, centred on (0,0); the engine scales it to the video.
import { DISPLAY } from "./captions.js";
import { isUrdu, URDU_FONTS } from "./render.js";

const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const easeOutCubic = (t) => 1 - Math.pow(1 - t, 3);
const easeOutBack = (t) => { const c1 = 1.70158, c3 = c1 + 1; return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2); };
const lerp = (a, b, t) => a + (b - a) * t;
/** 0..1 progress of something that starts at `delay` and takes `dur` seconds. */
const rev = (t, delay, dur = 0.4) => easeOutCubic(clamp((t - delay) / dur));
const pop = (t, delay, dur = 0.4) => easeOutBack(clamp((t - delay) / dur));
function easeOutBounce(x) {
  const n1 = 7.5625, d1 = 2.75;
  if (x < 1 / d1) return n1 * x * x;
  if (x < 2 / d1) return n1 * (x -= 1.5 / d1) * x + 0.75;
  if (x < 2.5 / d1) return n1 * (x -= 2.25 / d1) * x + 0.9375;
  return n1 * (x -= 2.625 / d1) * x + 0.984375;
}

export const ACCENTS = ["#ffd23f", "#ff4d6d", "#42d3c8", "#a3e635", "#a78bfa", "#22d3ee", "#fb923c", "#ffffff"];
export const TITLE_FONTS = { anton: "Anton", bebas: "Bebas Neue", mont: "Montserrat", poppins: "Poppins", pacifico: "Pacifico", playfair: "Playfair Display", bangers: "Bangers", bungee: "Bungee", marker: "Marker" };
export const TITLE_ANIMS = [["pop", "Pop"], ["fade", "Fade"], ["up", "Slide up"], ["zoom", "Zoom in"], ["slide", "Slide in"], ["none", "None"]];

function shade(hex, k) {                    // k>0 lighter, k<0 darker
  const c = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
  const m = k > 0 ? 255 : 0, a = Math.abs(k);
  return `rgb(${c.map((v) => Math.round(v + (m - v) * a)).join(",")})`;
}
const rgba = (hex, a) => { const c = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)); return `rgba(${c[0]},${c[1]},${c[2]},${a})`; };

// ---------- drawing helpers ----------
let UF = URDU_FONTS.nastaliq;            // the Urdu font for the title being drawn

/**
 * Draw (multi-line) text centred on (x, y).
 * o: size, font, weight, italic, color, align, maxW, stroke {w,c}, shadow {x,y,c}, glow {c,blur}, upper, track, alpha, lh
 */
function T(ctx, str, x, y, o = {}) {
  str = String(str ?? "");
  const ur = isUrdu(str);
  const lines = (o.upper && !ur ? str.toUpperCase() : str).split("\n");
  let size = o.size || 60;
  const family = ur ? UF.stack : DISPLAY[o.font || "mont"] || DISPLAY.mont;
  const weight = ur ? ((o.weight ?? 800) >= 700 ? 700 : 400) : o.weight ?? 800;
  const setFont = (s) => {
    ctx.font = `${o.italic && !ur ? "italic " : ""}${weight} ${s}px ${family}`;
    if ("letterSpacing" in ctx) ctx.letterSpacing = !ur && o.track ? `${(o.track * s).toFixed(2)}px` : "0px";
  };
  setFont(size);
  ctx.direction = ur ? "rtl" : "ltr"; ctx.textBaseline = "middle"; ctx.textAlign = o.align || "center"; ctx.lineJoin = "round"; ctx.miterLimit = 2;
  let wmax = Math.max(...lines.map((l) => ctx.measureText(l).width));
  if (o.maxW && wmax > o.maxW) { size *= o.maxW / wmax; setFont(size); wmax = o.maxW; }
  const lh = size * (o.lh || (ur ? 1.7 : 1.12));
  const h = lh * lines.length;
  ctx.save();
  if (o.alpha != null) ctx.globalAlpha *= o.alpha;
  lines.forEach((ln, i) => {
    const ly = y - h / 2 + lh / 2 + i * lh;
    if (o.shadow) { ctx.fillStyle = o.shadow.c; ctx.fillText(ln, x + size * o.shadow.x, ly + size * o.shadow.y); }
    if (o.stroke) { ctx.lineWidth = size * o.stroke.w; ctx.strokeStyle = o.stroke.c; ctx.strokeText(ln, x, ly); }
    if (o.glow) { ctx.shadowColor = o.glow.c; ctx.shadowBlur = size * o.glow.blur; }
    ctx.fillStyle = o.color || "#fff"; ctx.fillText(ln, x, ly);
    ctx.shadowBlur = 0;
  });
  ctx.restore();
  return { w: wmax, h, size };
}
function rr(ctx, x, y, w, h, r) {
  r = Math.max(0, Math.min(r, w / 2, h / 2));
  ctx.beginPath();
  ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
}
function box(ctx, x, y, w, h, r, fill, stroke, lw = 4) {
  rr(ctx, x, y, w, h, r);
  if (fill) { ctx.fillStyle = fill; ctx.fill(); }
  if (stroke) { ctx.lineWidth = lw; ctx.strokeStyle = stroke; ctx.stroke(); }
}
const dropShadow = (ctx, on = true, blur = 40, c = "rgba(0,0,0,.45)", dy = 14) => { ctx.shadowColor = on ? c : "transparent"; ctx.shadowBlur = on ? blur : 0; ctx.shadowOffsetY = on ? dy : 0; };
const noShadow = (ctx) => { ctx.shadowColor = "transparent"; ctx.shadowBlur = 0; ctx.shadowOffsetY = 0; };
const lines = (s) => String(s ?? "").split("\n").map((x) => x.trim()).filter(Boolean);

// ---------- icons (centred on x, y; s = size) ----------
const icon = {
  check(c, x, y, s, color, prog = 1, lw) {
    const pts = [[-0.5, 0.05], [-0.15, 0.42], [0.55, -0.4]];
    const l1 = Math.hypot(0.35, 0.37), l2 = Math.hypot(0.7, 0.82), tot = l1 + l2, d = tot * clamp(prog);
    c.save(); c.lineWidth = lw || s * 0.2; c.lineCap = "round"; c.lineJoin = "round"; c.strokeStyle = color; c.beginPath();
    c.moveTo(x + pts[0][0] * s, y + pts[0][1] * s);
    if (d <= l1) c.lineTo(x + (pts[0][0] + (pts[1][0] - pts[0][0]) * (d / l1)) * s, y + (pts[0][1] + (pts[1][1] - pts[0][1]) * (d / l1)) * s);
    else {
      c.lineTo(x + pts[1][0] * s, y + pts[1][1] * s);
      const k = (d - l1) / l2;
      c.lineTo(x + (pts[1][0] + (pts[2][0] - pts[1][0]) * k) * s, y + (pts[1][1] + (pts[2][1] - pts[1][1]) * k) * s);
    }
    c.stroke(); c.restore();
  },
  star(c, x, y, r, color, frac = 1, dim = "rgba(255,255,255,.22)") {
    const path = () => { c.beginPath(); for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + (i * Math.PI) / 5, rad = i % 2 ? r * 0.42 : r; c.lineTo(x + Math.cos(a) * rad, y + Math.sin(a) * rad); } c.closePath(); };
    c.save(); path(); c.fillStyle = dim; c.fill();
    if (frac > 0) { c.save(); path(); c.clip(); c.fillStyle = color; c.fillRect(x - r, y - r, 2 * r * clamp(frac), 2 * r); c.restore(); }
    c.restore();
  },
  heart(c, x, y, s, color) {
    c.save(); c.translate(x, y); c.scale(s, s); c.fillStyle = color; c.beginPath();
    c.moveTo(0, 0.55); c.bezierCurveTo(-1.1, -0.1, -0.6, -0.95, 0, -0.4); c.bezierCurveTo(0.6, -0.95, 1.1, -0.1, 0, 0.55); c.fill(); c.restore();
  },
  bell(c, x, y, s, color) {
    c.save(); c.translate(x, y); c.scale(s, s); c.fillStyle = color; c.beginPath();
    c.moveTo(0, -0.78); c.bezierCurveTo(0.5, -0.78, 0.62, -0.35, 0.62, 0.1); c.lineTo(0.62, 0.3); c.lineTo(0.82, 0.48); c.lineTo(-0.82, 0.48); c.lineTo(-0.62, 0.3);
    c.lineTo(-0.62, 0.1); c.bezierCurveTo(-0.62, -0.35, -0.5, -0.78, 0, -0.78); c.fill();
    c.beginPath(); c.arc(0, 0.7, 0.17, 0, Math.PI * 2); c.fill(); c.beginPath(); c.arc(0, -0.86, 0.1, 0, Math.PI * 2); c.fill(); c.restore();
  },
  pin(c, x, y, s, color, hole = "#111") {
    c.save(); c.translate(x, y); c.scale(s, s); c.fillStyle = color; c.beginPath();
    c.moveTo(0, 0.95); c.bezierCurveTo(-0.3, 0.45, -0.7, 0.15, -0.7, -0.25); c.arc(0, -0.25, 0.7, Math.PI, 0); c.bezierCurveTo(0.7, 0.15, 0.3, 0.45, 0, 0.95); c.fill();
    c.fillStyle = hole; c.beginPath(); c.arc(0, -0.25, 0.27, 0, Math.PI * 2); c.fill(); c.restore();
  },
  bookmark(c, x, y, s, color) {
    c.save(); c.translate(x, y); c.scale(s, s); c.fillStyle = color; c.beginPath();
    c.moveTo(-0.5, -0.8); c.lineTo(0.5, -0.8); c.lineTo(0.5, 0.8); c.lineTo(0, 0.4); c.lineTo(-0.5, 0.8); c.closePath(); c.fill(); c.restore();
  },
  bubble(c, x, y, s, color) {
    c.save(); c.translate(x, y); c.scale(s, s); c.fillStyle = color; rr(c, -0.85, -0.65, 1.7, 1.15, 0.35); c.fill();
    c.beginPath(); c.moveTo(-0.45, 0.4); c.lineTo(-0.55, 0.9); c.lineTo(0.05, 0.45); c.closePath(); c.fill(); c.restore();
  },
  share(c, x, y, s, color) {
    c.save(); c.translate(x, y); c.scale(s, s); c.fillStyle = color; c.beginPath();
    c.moveTo(0.85, -0.05); c.lineTo(0.1, -0.78); c.lineTo(0.1, -0.38); c.bezierCurveTo(-0.65, -0.34, -0.9, 0.1, -0.95, 0.72); c.bezierCurveTo(-0.6, 0.3, -0.3, 0.18, 0.1, 0.2); c.lineTo(0.1, 0.62); c.closePath(); c.fill(); c.restore();
  },
  phone(c, x, y, s, color) {
    c.save(); c.translate(x, y); c.rotate(-0.6); c.scale(s, s); c.fillStyle = color;
    rr(c, -0.4, -0.85, 0.8, 1.7, 0.18); c.fill(); c.fillStyle = "rgba(0,0,0,.35)"; rr(c, -0.3, -0.7, 0.6, 1.2, 0.08); c.fill(); c.restore();
  },
};
function arrowTo(c, x0, y0, x1, y1, bend, prog, color, lw) {          // a curved arrow, drawn progressively
  const mx = (x0 + x1) / 2 + bend, my = (y0 + y1) / 2;
  c.save(); c.strokeStyle = color; c.fillStyle = color; c.lineWidth = lw; c.lineCap = "round";
  const N = 40, n = Math.floor(N * clamp(prog));
  c.beginPath();
  for (let i = 0; i <= n; i++) { const t = i / N, px = (1 - t) * (1 - t) * x0 + 2 * (1 - t) * t * mx + t * t * x1, py = (1 - t) * (1 - t) * y0 + 2 * (1 - t) * t * my + t * t * y1; i ? c.lineTo(px, py) : c.moveTo(px, py); }
  c.stroke();
  if (prog >= 1) {
    const ang = Math.atan2(y1 - my, x1 - mx);
    c.beginPath(); c.moveTo(x1, y1); c.lineTo(x1 - Math.cos(ang - 0.5) * lw * 4, y1 - Math.sin(ang - 0.5) * lw * 4); c.lineTo(x1 - Math.cos(ang + 0.5) * lw * 4, y1 - Math.sin(ang + 0.5) * lw * 4); c.closePath(); c.fill();
  }
  c.restore();
}
function numParts(s) {
  const m = String(s ?? "").match(/-?\d[\d,]*\.?\d*/);
  if (!m) return null;
  const raw = m[0];
  return { pre: s.slice(0, m.index), suf: s.slice(m.index + raw.length), commas: raw.includes(","), dec: raw.includes(".") ? raw.split(".")[1].length : 0, target: parseFloat(raw.replace(/,/g, "")) };
}
const fmtNum = (k, v) => (k.commas ? v.toLocaleString("en-US", { minimumFractionDigits: k.dec, maximumFractionDigits: k.dec }) : v.toFixed(k.dec));

// ---------- the template catalog ----------
// w,h: rough size in design units (for the dashed selection box).  at: default centre (fractions of the picture).
// f: default texts. fields: [key, label, multi-line?].  fontable: the "Font" choice applies.
const NAVY = "#141a2b", INK = "#0e1118";
const tpl = (o) => ({ dur: 3, at: { x: 0.5, y: 0.5 }, anim: "pop", accent: "#ffd23f", ...o });

export const TITLE_TEMPLATES = [
  // ----- Titles -----
  tpl({ id: "plain", name: "Text", cat: "Titles", w: 880, h: 180, accent: "#ffffff", fontable: true, f: { text: "Your text" }, fields: [["text", "Text", true]],
    draw(c, f, p) { const font = p.font || "anton"; T(c, f.text, 0, 0, { size: 150, font, weight: font === "anton" || font === "bangers" ? 400 : 800, color: p.acc, maxW: 880, stroke: { w: 0.12, c: "#000" }, shadow: { x: 0.03, y: 0.05, c: "rgba(0,0,0,.45)" } }); } }),
  tpl({ id: "bigword", name: "Big Word", cat: "Titles", w: 900, h: 420, accent: "#ffffff", dur: 3, anim: "zoom", f: { text: "YAHI" }, fields: [["text", "Word"]],
    draw(c, f, p) { T(c, f.text, 0, 0, { size: 520, font: "anton", weight: 400, upper: true, color: p.acc, maxW: 900, shadow: { x: 0.015, y: 0.025, c: "rgba(0,0,0,.35)" } }); } }),
  tpl({ id: "headline", name: "Headline", cat: "Titles", w: 800, h: 420, f: { text: "YOUR FIRST\nTHREE SECONDS\nDECIDE EVERYTHING" }, fields: [["text", "Lines (one per line)", true]],
    draw(c, f, p) {
      const L = lines(f.text), mid = Math.floor((L.length - 1) / 2);
      const hs = L.map((_, i) => (i === mid ? 130 : 78)), total = hs.reduce((a, b) => a + b * 1.05, 0);
      let y = -total / 2;
      L.forEach((ln, i) => {
        const r = rev(p.t, i * 0.18, 0.4), h = hs[i] * 1.05; y += h / 2;
        T(c, ln, 0, y + (1 - r) * 40, { size: hs[i], font: "anton", weight: 400, upper: true, color: i === mid ? p.acc : "#fff", maxW: 800, alpha: r, shadow: { x: 0.03, y: 0.05, c: "rgba(0,0,0,.5)" } });
        y += h / 2;
      });
    } }),
  tpl({ id: "quote", name: "Quote", cat: "Titles", w: 820, h: 520, anim: "fade", fontable: true, f: { text: "Jo dega,\nwohi lautega", by: "Aditi Rao" }, fields: [["text", "Quote", true], ["by", "Name"]],
    draw(c, f, p) {
      const font = p.font || "playfair";
      T(c, "“", -300, -190, { size: 420, font: "playfair", weight: 700, color: p.acc, alpha: rev(p.t, 0, 0.5) * 0.9 });
      T(c, f.text, 0, -10, { size: 92, font, weight: font === "playfair" ? 700 : 800, italic: font === "playfair", color: "#fff", maxW: 800, alpha: rev(p.t, 0.2, 0.5), shadow: { x: 0.02, y: 0.04, c: "rgba(0,0,0,.5)" } });
      T(c, "— " + f.by, 0, 200, { size: 48, font: "poppins", weight: 700, color: p.acc, alpha: rev(p.t, 0.6, 0.5) });
    } }),
  tpl({ id: "framed", name: "Framed Text", cat: "Titles", w: 760, h: 340, accent: "#22d3ee", f: { text: "NO EXCUSES", sub: "..." }, fields: [["text", "Text"]],
    draw(c, f, p) {
      const a = rev(p.t, 0, 0.5), W = 340 * a + 40, Hh = 120 * a + 30, L = 70;
      c.strokeStyle = p.acc; c.lineWidth = 12; c.lineCap = "square";
      for (const [sx, sy] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) { c.beginPath(); c.moveTo(sx * W, sy * Hh - sy * -L * 0 + sy * 0); c.moveTo(sx * W - sx * L, sy * Hh); c.lineTo(sx * W, sy * Hh); c.lineTo(sx * W, sy * Hh - sy * L); c.stroke(); }
      T(c, f.text, 0, -6, { size: 120, font: "anton", weight: 400, color: "#fff", maxW: 620, upper: true, alpha: rev(p.t, 0.2, 0.4) });
      const dots = Math.floor(p.t * 3) % 4;
      for (let i = 0; i < 3; i++) { c.fillStyle = i < dots ? p.acc : "rgba(255,255,255,.3)"; c.beginPath(); c.arc((i - 1) * 40, 105, 9, 0, Math.PI * 2); c.fill(); }
    } }),
  tpl({ id: "blocks", name: "Bounce Blocks", cat: "Titles", w: 800, h: 520, dur: 3.5, f: { text: "GOOD\nMOOD" }, fields: [["text", "Words (one per line)", true]],
    draw(c, f, p) {
      const cols = [p.acc, "#ff5d6c", "#42d3c8", "#a78bfa"];
      const L = lines(f.text).map((x) => x.toUpperCase()), size = 230, lh = size * 1.0;
      let n = 0;
      L.forEach((ln, li) => {
        c.font = `400 ${size}px ${DISPLAY.bungee}`;
        const w = [...ln].reduce((a, ch) => a + c.measureText(ch).width, 0), fit = Math.min(1, 780 / w);
        let x = -w * fit / 2;
        [...ln].forEach((ch) => {
          const cw = c.measureText(ch).width * fit, t = p.t - 0.08 * n, k = clamp(t / 0.7);
          const dy = k <= 0 ? -400 : -(1 - easeOutBounce(k)) * 340;
          c.save(); c.globalAlpha *= clamp(t / 0.08);
          const col = cols[n % cols.length], y = (li - (L.length - 1) / 2) * lh + dy;
          T(c, ch, x + cw / 2, y + 8, { size: size * fit, font: "bungee", weight: 400, color: shade(col, -0.55) });
          T(c, ch, x + cw / 2, y, { size: size * fit, font: "bungee", weight: 400, color: col, stroke: { w: 0.05, c: "#111" } });
          c.restore(); x += cw; n++;
        });
      });
    } }),
  tpl({ id: "neonsign", name: "Neon Sign", cat: "Titles", w: 760, h: 300, anim: "fade", dur: 4, accent: "#ff3df0", f: { text: "OPEN" }, fields: [["text", "Text"]],
    draw(c, f, p) {
      const flick = Math.sin(p.t * 47) + Math.sin(p.t * 13) > 1.6 && p.t > 0.6 ? 0.35 : 1;
      c.globalAlpha *= flick;
      T(c, f.text, 0, 0, { size: 280, font: "bebas", weight: 400, upper: true, color: shade(p.acc, 0.8), maxW: 740, track: 0.06, glow: { c: p.acc, blur: 0.5 }, stroke: { w: 0.03, c: p.acc } });
    } }),

  // ----- Numbers -----
  tpl({ id: "figure", name: "Big Number", cat: "Numbers", w: 700, h: 560, accent: "#3b82f6", f: { value: "90", label: "days of posting\nevery single day" }, fields: [["value", "Number"], ["label", "Caption", true]],
    draw(c, f, p) {
      const k = numParts(f.value), prog = easeOutCubic(clamp(p.t / 1.3));
      const txt = k ? k.pre + fmtNum(k, k.target * prog) + k.suf : f.value;
      const g = c.createLinearGradient(0, -260, 0, 20); g.addColorStop(0, shade(p.acc, 0.45)); g.addColorStop(1, p.acc);
      T(c, txt, 0, -110, { size: 400, font: "anton", weight: 400, color: g, maxW: 700, glow: { c: rgba(p.acc.length === 7 ? p.acc : "#3b82f6", 0.6), blur: 0.15 } });
      T(c, f.label, 0, 200, { size: 50, font: "poppins", weight: 700, color: "#fff", maxW: 700, lh: 1.3, alpha: rev(p.t, 0.8, 0.5), shadow: { x: 0.03, y: 0.05, c: "rgba(0,0,0,.5)" } });
    } }),
  tpl({ id: "statbar", name: "Stat Bar", cat: "Numbers", w: 720, h: 420, accent: "#42d3c8", f: { label: "Aura Points", value: "+999", percent: "85" }, fields: [["label", "Label"], ["value", "Number"], ["percent", "Bar fill (%)"]],
    draw(c, f, p) {
      const k = numParts(f.value), prog = easeOutCubic(clamp(p.t / 1.4)), pc = clamp(parseFloat(f.percent) / 100 || 0.8);
      T(c, f.label, 0, -215, { size: 54, font: "poppins", weight: 700, color: "rgba(255,255,255,.8)", maxW: 700 });
      T(c, k ? k.pre + fmtNum(k, k.target * prog) + k.suf : f.value, 0, -50, { size: 230, font: "anton", weight: 400, color: "#fff", maxW: 700, glow: { c: p.acc, blur: 0.25 } });
      box(c, -320, 120, 640, 38, 19, "rgba(255,255,255,.15)");
      if (prog > 0.01) { dropShadow(c, true, 30, p.acc, 0); box(c, -320, 120, Math.max(38, 640 * pc * prog), 38, 19, p.acc); noShadow(c); }
    } }),
  tpl({ id: "versus", name: "Versus", cat: "Numbers", w: 800, h: 700, accent: "#ffd23f", f: { a: "2 HOURS", b: "1 MINUTE", mid: "VS" }, fields: [["a", "First"], ["b", "Second"], ["mid", "Middle"]],
    draw(c, f, p) {
      const r1 = rev(p.t, 0, 0.45), r2 = rev(p.t, 0.2, 0.45);
      dropShadow(c); box(c, -380 - (1 - r1) * 900, -330, 760, 230, 40, NAVY, "rgba(255,255,255,.2)", 6); noShadow(c);
      T(c, f.a, -(1 - r1) * 900, -215, { size: 120, font: "anton", weight: 400, upper: true, color: "#fff", maxW: 680 });
      dropShadow(c); box(c, -380 + (1 - r2) * 900, 100, 760, 230, 40, p.acc); noShadow(c);
      T(c, f.b, (1 - r2) * 900, 215, { size: 120, font: "anton", weight: 400, upper: true, color: INK, maxW: 680 });
      const s = pop(p.t, 0.5, 0.4);
      c.save(); c.translate(0, 0); c.scale(s, s); box(c, -80, -80, 160, 160, 80, "#ff4d6d", "#fff", 8); T(c, f.mid, 0, 4, { size: 70, font: "anton", weight: 400, color: "#fff" }); c.restore();
    } }),
  tpl({ id: "rating", name: "Star Rating", cat: "Numbers", w: 760, h: 320, accent: "#ffc83d", f: { value: "4.9", label: "Customer rating" }, fields: [["value", "Rating (0-5)"], ["label", "Label"]],
    draw(c, f, p) {
      const v = clamp(parseFloat(f.value) || 4.9, 0, 5);
      for (let i = 0; i < 5; i++) {
        const k = pop(p.t, i * 0.16, 0.4), fill = clamp(v - i) * clamp((p.t - i * 0.16) / 0.3);
        c.save(); c.translate(-300 + i * 150, -40); c.scale(k, k); icon.star(c, 0, 0, 64, p.acc, fill); c.restore();
      }
      T(c, f.value + " / 5", 0, 90, { size: 90, font: "anton", weight: 400, color: "#fff", alpha: rev(p.t, 0.9, 0.4) });
      T(c, f.label, 0, 170, { size: 46, font: "poppins", weight: 600, color: "rgba(255,255,255,.8)", maxW: 700, alpha: rev(p.t, 1.1, 0.4) });
    } }),
  tpl({ id: "countdown", name: "Countdown", cat: "Numbers", w: 520, h: 520, dur: 3, accent: "#ff4d6d", f: { from: "3" }, fields: [["from", "Start from"]],
    draw(c, f, p) {
      const from = Math.max(1, Math.round(parseFloat(f.from) || 3)), n = Math.max(1, from - Math.floor(p.t)), frac = p.t % 1;
      const s = 1 + 0.35 * Math.exp(-frac * 9);
      c.lineWidth = 26; c.strokeStyle = "rgba(255,255,255,.18)"; c.beginPath(); c.arc(0, 0, 220, 0, Math.PI * 2); c.stroke();
      c.strokeStyle = p.acc; c.lineCap = "round"; c.beginPath(); c.arc(0, 0, 220, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * (1 - frac)); c.stroke();
      c.save(); c.scale(s, s); T(c, String(n), 0, 8, { size: 320, font: "anton", weight: 400, color: "#fff", shadow: { x: 0.02, y: 0.04, c: "rgba(0,0,0,.45)" } }); c.restore();
    } }),

  // ----- Lists -----
  tpl({ id: "list", name: "List", cat: "Lists", w: 800, h: 520, f: { title: "Top 3 wajahein", items: "Pehli wajah\nDoosri wajah\nTeesri wajah" }, fields: [["title", "Title"], ["items", "Items (one per line)", true]],
    draw(c, f, p) {
      const L = lines(f.items).slice(0, 7), row = 110, total = row * L.length + 130, top = -total / 2;
      T(c, f.title, 0, top + 40, { size: 78, font: "anton", weight: 400, upper: true, color: "#fff", maxW: 780, alpha: rev(p.t, 0, 0.4) });
      box(c, -90, top + 96, 180 * rev(p.t, 0.1, 0.4), 8, 4, p.acc);
      L.forEach((ln, i) => {
        const r = rev(p.t, 0.35 + i * 0.35, 0.4), y = top + 190 + i * row;
        c.save(); c.globalAlpha *= r; c.translate(-(1 - r) * 120, 0);
        dropShadow(c, true, 20, "rgba(0,0,0,.35)", 6); box(c, -380, y - 42, 760, 84, 42, NAVY, "rgba(255,255,255,.14)", 3); noShadow(c);
        c.fillStyle = p.acc; c.beginPath(); c.arc(-336, y, 30, 0, Math.PI * 2); c.fill();
        T(c, String(i + 1), -336, y + 2, { size: 38, font: "anton", weight: 400, color: INK });
        T(c, ln, 20, y + 2, { size: 46, font: "poppins", weight: 700, color: "#fff", maxW: 620 });
        c.restore();
      });
    } }),
  tpl({ id: "checklist", name: "Checklist", cat: "Lists", w: 760, h: 600, accent: "#16a34a", anim: "up", f: { title: "Life ka paper", items: "Bus 2 ghante wahid\nPaanch 2 line\n50 min walk\nPhone band 8 baje" }, fields: [["title", "Title"], ["items", "Items (one per line)", true]],
    draw(c, f, p) {
      const L = lines(f.items).slice(0, 6), row = 100, h = 150 + row * L.length, top = -h / 2;
      c.save(); c.rotate(-0.025); dropShadow(c, true, 40, "rgba(0,0,0,.4)", 16); box(c, -360, top, 720, h, 22, "#fbf8ef"); noShadow(c);
      T(c, f.title, 0, top + 62, { size: 66, font: "marker", weight: 400, color: "#1f2937", maxW: 660 });
      L.forEach((ln, i) => {
        const y = top + 150 + i * row, r = rev(p.t, 0.3 + i * 0.4, 0.3);
        c.strokeStyle = "rgba(60,80,120,.25)"; c.lineWidth = 3; c.beginPath(); c.moveTo(-320, y + 40); c.lineTo(320, y + 40); c.stroke();
        T(c, ln, -260, y, { size: 44, font: "poppins", weight: 600, color: "#1f2937", align: "left", maxW: 520, alpha: r });
        icon.check(c, 290, y, 70, p.acc, clamp((p.t - 0.45 - i * 0.4) / 0.35), 14);
      });
      c.restore();
    } }),
  tpl({ id: "acronym", name: "Acronym", cat: "Lists", w: 800, h: 520, accent: "#22d3ee", f: { items: "Systematic\nInvestment\nPlan" }, fields: [["items", "Words (one per line)", true]],
    draw(c, f, p) {
      const L = lines(f.items).slice(0, 6), row = 150, top = -(row * L.length) / 2;
      L.forEach((w, i) => {
        const r = pop(p.t, 0.2 + i * 0.4, 0.45), y = top + row / 2 + i * row, first = [...w][0] || "";
        c.save(); c.translate(-330, y); c.scale(r, r); dropShadow(c, true, 22, "rgba(0,0,0,.4)", 8); box(c, -62, -62, 124, 124, 26, p.acc); noShadow(c);
        T(c, first.toUpperCase(), 0, 4, { size: 100, font: "anton", weight: 400, color: INK }); c.restore();
        c.save(); c.globalAlpha *= clamp(r); T(c, w, -240 + (1 - clamp(r)) * 60, y + 2, { size: 76, font: "poppins", weight: 700, color: "#fff", align: "left", maxW: 560, shadow: { x: 0.03, y: 0.05, c: "rgba(0,0,0,.5)" } }); c.restore();
      });
    } }),
  tpl({ id: "step", name: "Step", cat: "Lists", w: 700, h: 520, accent: "#42d3c8", f: { label: "STEP", step: "3", text: "Pehle system banao" }, fields: [["label", "Label"], ["step", "Number"], ["text", "Text", true]],
    draw(c, f, p) {
      const r = pop(p.t, 0, 0.5);
      c.save(); c.scale(r, r);
      dropShadow(c, true, 60, p.acc, 0); c.fillStyle = p.acc; c.beginPath(); c.arc(0, -120, 120, 0, Math.PI * 2); c.fill(); noShadow(c);
      T(c, f.step, 0, -116, { size: 190, font: "anton", weight: 400, color: INK }); c.restore();
      T(c, f.label, 0, -290, { size: 50, font: "poppins", weight: 800, color: p.acc, track: 0.3, alpha: rev(p.t, 0.2, 0.4) });
      T(c, f.text, 0, 140, { size: 84, font: "anton", weight: 400, upper: true, color: "#fff", maxW: 700, alpha: rev(p.t, 0.4, 0.4), shadow: { x: 0.03, y: 0.05, c: "rgba(0,0,0,.5)" } });
    } }),

  // ----- Name tags -----
  tpl({ id: "namebracket", name: "Name Bracket", cat: "Name tags", w: 780, h: 300, at: { x: 0.5, y: 0.78 }, accent: "#22d3ee", f: { name: "Aditi Rao", role: "Design lead" }, fields: [["name", "Name"], ["role", "Role"]],
    draw(c, f, p) {
      const a = rev(p.t, 0, 0.5), W = 80 + 300 * a, Hh = 105, L = 52;
      c.strokeStyle = p.acc; c.lineWidth = 10; c.lineCap = "square";
      for (const [sx, sy] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) { c.beginPath(); c.moveTo(sx * W - sx * L, sy * Hh); c.lineTo(sx * W, sy * Hh); c.lineTo(sx * W, sy * Hh - sy * L); c.stroke(); }
      T(c, f.name, 0, -22, { size: 100, font: "anton", weight: 400, color: "#fff", maxW: 560, alpha: rev(p.t, 0.2, 0.4) });
      T(c, f.role, 0, 52, { size: 42, font: "poppins", weight: 600, color: p.acc, maxW: 560, alpha: rev(p.t, 0.35, 0.4) });
    } }),
  tpl({ id: "lowerthird", name: "Lower Third", cat: "Name tags", w: 820, h: 190, at: { x: 0.5, y: 0.8 }, anim: "slide", f: { name: "Bin Abid", role: "Owner, Achhra Bazaar" }, fields: [["name", "Name"], ["role", "Role"]],
    draw(c, f, p) {
      const a = rev(p.t, 0, 0.5);
      dropShadow(c, true, 30, "rgba(0,0,0,.4)", 8); box(c, -400, -80, 800 * a, 160, 20, "rgba(14,17,24,.92)"); noShadow(c);
      c.fillStyle = p.acc; c.fillRect(-400, -80, 16, 160);
      T(c, f.name, -360, -22, { size: 70, font: "poppins", weight: 800, color: "#fff", align: "left", maxW: 700, alpha: rev(p.t, 0.25, 0.4) });
      T(c, f.role, -360, 40, { size: 40, font: "poppins", weight: 500, color: p.acc, align: "left", maxW: 700, alpha: rev(p.t, 0.4, 0.4) });
    } }),
  tpl({ id: "location", name: "Location Tag", cat: "Name tags", w: 700, h: 180, at: { x: 0.5, y: 0.18 }, accent: "#ff4d6d", f: { text: "Achhra Bazaar, Lahore" }, fields: [["text", "Place"]],
    draw(c, f, p) {
      c.font = `700 56px ${DISPLAY.poppins}`; const w = Math.min(560, c.measureText(f.text).width) + 130, k = easeOutBounce(clamp(p.t / 0.6));
      dropShadow(c, true, 30, "rgba(0,0,0,.4)", 10); box(c, -w / 2, -62, w * rev(p.t, 0.1, 0.4), 124, 62, "#fff"); noShadow(c);
      icon.pin(c, -w / 2 + 62, -50 + 50 * k - 50, 54, p.acc, "#fff");
      T(c, f.text, 40, 2, { size: 56, font: "poppins", weight: 700, color: INK, maxW: 560, alpha: rev(p.t, 0.3, 0.4) });
    } }),
  tpl({ id: "contact", name: "Contact Card", cat: "Name tags", w: 820, h: 420, at: { x: 0.5, y: 0.72 }, accent: "#25d366", anim: "up", dur: 4, f: { name: "Bin Abid Cosmetics", phone: "0300-1234567", address: "Achhra Bazaar, Lahore" }, fields: [["name", "Shop"], ["phone", "Phone"], ["address", "Address"]],
    draw(c, f, p) {
      dropShadow(c, true, 40, "rgba(0,0,0,.5)", 14); box(c, -400, -190, 800, 380, 36, NAVY, "rgba(255,255,255,.14)", 4); noShadow(c);
      c.fillStyle = p.acc; rr(c, -400, -190, 22, 380, 11); c.fill();
      T(c, f.name, 20, -110, { size: 68, font: "anton", weight: 400, upper: true, color: "#fff", maxW: 700, alpha: rev(p.t, 0.1, 0.4) });
      const r = pop(p.t, 0.3, 0.45);
      c.save(); c.translate(-320, 10); c.scale(r, r); c.fillStyle = p.acc; c.beginPath(); c.arc(0, 0, 50, 0, Math.PI * 2); c.fill(); icon.phone(c, 0, 0, 44, "#fff"); c.restore();
      T(c, f.phone, -250, 6, { size: 70, font: "poppins", weight: 800, color: p.acc, align: "left", maxW: 600, alpha: rev(p.t, 0.4, 0.4) });
      icon.pin(c, -320, 118, 36, "#ff4d6d", NAVY);
      T(c, f.address, -250, 118, { size: 46, font: "poppins", weight: 600, color: "rgba(255,255,255,.85)", align: "left", maxW: 600, alpha: rev(p.t, 0.55, 0.4) });
    } }),

  // ----- Buttons -----
  tpl({ id: "follow", name: "Follow Button", cat: "Buttons", w: 620, h: 300, accent: "#22d3ee", dur: 3.5, f: { text: "Follow", done: "Following", sub: "For more tips like this" }, fields: [["text", "Button"], ["done", "After press"], ["sub", "Small text"]],
    draw(c, f, p) {
      const pressed = p.t > 1.3, press = p.t > 1.2 && p.t < 1.4 ? 0.93 : 1;
      c.save(); c.scale(press, press); dropShadow(c, true, 40, rgba(p.acc, 0.5), 12);
      box(c, -280, -80, 560, 160, 80, pressed ? "#1f2937" : p.acc, pressed ? p.acc : null, 6); noShadow(c);
      if (pressed) icon.check(c, -160, 0, 62, p.acc, clamp((p.t - 1.35) / 0.3), 14); else { c.fillStyle = INK; c.fillRect(-182, -6, 52, 12); c.fillRect(-162, -26, 12, 52); }
      T(c, pressed ? f.done : f.text, 55, 3, { size: 76, font: "poppins", weight: 800, color: pressed ? "#fff" : INK, maxW: 330 }); c.restore();
      T(c, f.sub, 0, 150, { size: 44, font: "poppins", weight: 600, color: "rgba(255,255,255,.85)", maxW: 600, alpha: rev(p.t, 0.4, 0.4), shadow: { x: 0.03, y: 0.05, c: "rgba(0,0,0,.5)" } });
    } }),
  tpl({ id: "bell", name: "Notification Bell", cat: "Buttons", w: 640, h: 560, accent: "#ffd23f", dur: 3.5, f: { text: "Naya video,\nsabse pehle" }, fields: [["text", "Text", true]],
    draw(c, f, p) {
      const swing = Math.sin(p.t * 16) * 0.32 * Math.exp(-Math.max(0, p.t - 0.5) * 1.6) * (p.t > 0.4 ? 1 : 0);
      c.save(); c.translate(0, -150); c.rotate(swing); icon.bell(c, 0, 20, 150, p.acc); c.restore();
      const b = pop(p.t, 0.5, 0.4);
      c.save(); c.translate(95, -250); c.scale(b, b); c.fillStyle = "#ff3b3b"; c.beginPath(); c.arc(0, 0, 40, 0, Math.PI * 2); c.fill(); T(c, "1", 0, 3, { size: 52, font: "poppins", weight: 800, color: "#fff" }); c.restore();
      T(c, f.text, 0, 150, { size: 78, font: "poppins", weight: 800, color: "#fff", maxW: 620, alpha: rev(p.t, 0.3, 0.4), shadow: { x: 0.03, y: 0.05, c: "rgba(0,0,0,.5)" } });
    } }),
  tpl({ id: "engage", name: "Like Comment Share", cat: "Buttons", w: 760, h: 300, accent: "#ff4d6d", dur: 3.5, f: { a: "Like", b: "Comment", c: "Share" }, fields: [["a", "First"], ["b", "Second"], ["c", "Third"]],
    draw(c, f, p) {
      const items = [[f.a, "heart", "#ff4d6d"], [f.b, "bubble", "#22d3ee"], [f.c, "share", "#a3e635"]];
      items.forEach(([label, ic, col], i) => {
        const r = pop(p.t, i * 0.25, 0.45), beat = 1 + 0.12 * Math.max(0, Math.sin((p.t - 0.9 - i * 0.25) * 6)) * (p.t > 0.9 + i * 0.25 ? 1 : 0), x = (i - 1) * 260;
        c.save(); c.translate(x, -30); c.scale(r * beat, r * beat); dropShadow(c, true, 24, "rgba(0,0,0,.4)", 8);
        c.fillStyle = "#fff"; c.beginPath(); c.arc(0, 0, 90, 0, Math.PI * 2); c.fill(); noShadow(c); icon[ic](c, 0, ic === "bubble" ? 2 : 4, 58, col); c.restore();
        T(c, label, x, 110, { size: 44, font: "poppins", weight: 700, color: "#fff", alpha: rev(p.t, 0.2 + i * 0.25, 0.4), shadow: { x: 0.03, y: 0.05, c: "rgba(0,0,0,.5)" } });
      });
    } }),
  tpl({ id: "ask", name: "Save This", cat: "Buttons", w: 600, h: 640, accent: "#3b82f6", f: { text: "Save this\nfor later" }, fields: [["text", "Text", true]],
    draw(c, f, p) {
      const r = pop(p.t, 0, 0.5), ring = (p.t % 1.2) / 1.2;
      c.strokeStyle = rgba(p.acc.length === 7 ? p.acc : "#3b82f6", 0.5 * (1 - ring)); c.lineWidth = 10; c.beginPath(); c.arc(0, -120, 150 + 90 * ring, 0, Math.PI * 2); c.stroke();
      c.save(); c.translate(0, -120); c.scale(r, r); dropShadow(c, true, 50, rgba(p.acc.length === 7 ? p.acc : "#3b82f6", 0.6), 0); c.fillStyle = p.acc; c.beginPath(); c.arc(0, 0, 150, 0, Math.PI * 2); c.fill(); noShadow(c); icon.bookmark(c, 0, 0, 110, "#fff"); c.restore();
      T(c, f.text, 0, 150, { size: 96, font: "anton", weight: 400, upper: true, color: "#fff", maxW: 600, alpha: rev(p.t, 0.3, 0.4), shadow: { x: 0.03, y: 0.05, c: "rgba(0,0,0,.5)" } });
    } }),
  tpl({ id: "callout", name: "Arrow Callout", cat: "Buttons", w: 620, h: 520, accent: "#ffd23f", dur: 3.5, f: { text: "Yahan dekho" }, fields: [["text", "Text"]],
    draw(c, f, p) {
      const r = pop(p.t, 0, 0.4);
      c.save(); c.translate(-60, -150); c.scale(r, r); c.font = `800 70px ${DISPLAY.poppins}`; const w = Math.min(520, c.measureText(f.text).width) + 90;
      dropShadow(c, true, 30, "rgba(0,0,0,.4)", 10); box(c, -w / 2, -65, w, 130, 65, p.acc); noShadow(c);
      T(c, f.text, 0, 3, { size: 70, font: "poppins", weight: 800, color: INK, maxW: 520 }); c.restore();
      arrowTo(c, 40, -60, 140, 210, 90, clamp((p.t - 0.4) / 0.6), p.acc, 16);
    } }),

  // ----- Offers (for shops) -----
  tpl({ id: "price", name: "Price Tag", cat: "Offers", w: 720, h: 420, accent: "#ff4d6d", f: { price: "Rs 1,999", old: "Rs 3,999", badge: "50%\nOFF" }, fields: [["price", "Price"], ["old", "Old price"], ["badge", "Badge", true]],
    draw(c, f, p) {
      const r = pop(p.t, 0, 0.5);
      c.save(); c.rotate(-0.05); c.scale(r, r); dropShadow(c, true, 40, "rgba(0,0,0,.45)", 14);
      box(c, -330, -130, 660, 260, 50, "#fff"); noShadow(c);
      c.fillStyle = "#ececec"; c.beginPath(); c.arc(-280, 0, 18, 0, Math.PI * 2); c.fill();
      T(c, f.price, 20, -10, { size: 140, font: "anton", weight: 400, color: INK, maxW: 560 });
      T(c, f.old, 20, 88, { size: 50, font: "poppins", weight: 700, color: "#9aa0ab", maxW: 380 });
      c.strokeStyle = p.acc; c.lineWidth = 7; c.beginPath(); c.moveTo(-110, 90); c.lineTo(150, 86); c.stroke();
      c.restore();
      const b = pop(p.t, 0.5, 0.5);
      c.save(); c.translate(300, -150); c.rotate(0.22 + Math.sin(p.t * 3) * 0.04); c.scale(b, b); c.fillStyle = p.acc; c.beginPath(); c.arc(0, 0, 105, 0, Math.PI * 2); c.fill();
      c.strokeStyle = "#fff"; c.lineWidth = 6; c.setLineDash([14, 10]); c.beginPath(); c.arc(0, 0, 90, 0, Math.PI * 2); c.stroke(); c.setLineDash([]);
      T(c, f.badge, 0, 4, { size: 66, font: "anton", weight: 400, color: "#fff", maxW: 150 }); c.restore();
    } }),
  tpl({ id: "sale", name: "Sale Burst", cat: "Offers", w: 640, h: 640, accent: "#ffd23f", f: { text: "50%\nOFF" }, fields: [["text", "Text", true]],
    draw(c, f, p) {
      const r = pop(p.t, 0, 0.55), spin = p.t * 0.35, pulse = 1 + 0.03 * Math.sin(p.t * 6);
      c.save(); c.scale(r * pulse, r * pulse); c.rotate(spin); dropShadow(c, true, 40, "rgba(0,0,0,.45)", 12);
      c.fillStyle = p.acc; c.beginPath();
      for (let i = 0; i < 32; i++) { const a = (i * Math.PI) / 16, rad = i % 2 ? 250 : 305; c.lineTo(Math.cos(a) * rad, Math.sin(a) * rad); }
      c.closePath(); c.fill(); noShadow(c);
      c.fillStyle = shade(p.acc, -0.12); c.beginPath(); c.arc(0, 0, 215, 0, Math.PI * 2); c.fill(); c.restore();
      T(c, f.text, 0, 4, { size: 190, font: "anton", weight: 400, upper: true, color: "#d6192e", maxW: 400, lh: 1.0, stroke: { w: 0.04, c: "#fff" }, alpha: clamp(r) });
    } }),
  tpl({ id: "offer", name: "Offer Banner", cat: "Offers", w: 860, h: 260, at: { x: 0.5, y: 0.25 }, accent: "#ff4d6d", anim: "slide", f: { text: "Aaj sirf Rs 999!", sub: "Limited stock" }, fields: [["text", "Offer"], ["sub", "Small text"]],
    draw(c, f, p) {
      const a = rev(p.t, 0, 0.5);
      c.save(); c.rotate(-0.03); dropShadow(c, true, 36, "rgba(0,0,0,.45)", 12);
      c.fillStyle = p.acc; c.beginPath(); c.moveTo(-420, -90); c.lineTo(420 * a, -90); c.lineTo(450 * a, 0); c.lineTo(420 * a, 90); c.lineTo(-420, 90); c.lineTo(-390, 0); c.closePath(); c.fill(); noShadow(c);
      T(c, f.text, 0, -14, { size: 104, font: "anton", weight: 400, upper: true, color: "#fff", maxW: 780, alpha: rev(p.t, 0.25, 0.4) });
      T(c, f.sub, 0, 58, { size: 40, font: "poppins", weight: 700, color: "rgba(255,255,255,.9)", maxW: 700, alpha: rev(p.t, 0.4, 0.4) });
      c.restore();
    } }),
  tpl({ id: "infocard", name: "Info Card", cat: "Offers", w: 720, h: 520, accent: "#06b6d4", anim: "up", f: { header: "TIMING", rows: "Din: Roz\nWaqt: Subah 10 se raat 9\nJagah: Achhra Bazaar" }, fields: [["header", "Header"], ["rows", "Rows (Label: value)", true]],
    draw(c, f, p) {
      const L = lines(f.rows).slice(0, 5), row = 110, h = 130 + row * L.length, top = -h / 2;
      c.save(); c.rotate(-0.035); dropShadow(c, true, 40, "rgba(0,0,0,.45)", 16); box(c, -340, top, 680, h, 24, "#fff"); noShadow(c);
      c.fillStyle = p.acc; rr(c, -340, top, 680, 100, 24); c.fill(); c.fillRect(-340, top + 60, 680, 40);
      T(c, f.header, 0, top + 52, { size: 56, font: "poppins", weight: 800, upper: true, color: "#fff", track: 0.12, maxW: 620 });
      L.forEach((ln, i) => {
        const [lab, ...rest] = ln.split(":"), val = rest.join(":").trim(), y = top + 100 + 55 + i * row, r = rev(p.t, 0.2 + i * 0.25, 0.35);
        T(c, val ? lab.trim() : "", -300, y - 22, { size: 30, font: "poppins", weight: 600, color: "#7b8494", align: "left", alpha: r });
        T(c, val || ln, -300, y + (val ? 22 : 0), { size: 50, font: "poppins", weight: 800, color: INK, align: "left", maxW: 600, alpha: r });
      });
      c.restore();
    } }),
];
const PAGE_IDS = new Set(["bigword", "headline", "quote", "framed", "blocks", "neonsign", "figure", "statbar", "versus", "rating", "countdown", "list", "checklist",
  "acronym", "step", "follow", "bell", "engage", "ask", "price", "sale", "infocard"]);
TITLE_TEMPLATES.forEach((t) => { t.page = PAGE_IDS.has(t.id); });
export const PAGE_BACKGROUNDS = [["doodle", "Doodles"], ["grid", "Grid"], ["rays", "Rays"], ["midnight", "Midnight"], ["sunset", "Sunset"], ["ocean", "Ocean"], ["blur", "Blurred video"], ["solid", "Solid color"]];
export const PAGE_ANIMS = [["fade", "Fade"], ["wipe", "Wipe"], ["circle", "Circle"]];
export const TITLE_CATEGORIES = ["Titles", "Numbers", "Lists", "Name tags", "Buttons", "Offers"];
export const getTitleTemplate = (id) => TITLE_TEMPLATES.find((t) => t.id === id) || TITLE_TEMPLATES[0];

// ---------- drawing a title ----------
/** Is this title shown as a full page (its own background instead of sitting on the video)? */
export const isPageTitle = (title) => !!(title.page ?? getTitleTemplate(title.tpl).page);
/** Where a title is centred (fractions of the picture). Full pages sit a little high, leaving room for the captions. */
function posOf(title, tp) {
  const page = isPageTitle(title);
  return { x: title.x ?? tp.at.x, y: title.y ?? (page && tp.at.y === 0.5 ? 0.42 : tp.at.y) };
}
/** @param title {tpl, start, end, x, y, scale, rot, accent, anim, font, page, bg, bgColor, pageAnim, f:{…}} */
export function drawTitle(ctx, W, H, title, t, opts = {}) {
  const tp = getTitleTemplate(title.tpl);
  const local = t - title.start, dur = title.end - title.start;
  if (local < 0 || local > dur) return;
  UF = URDU_FONTS[opts.urduFont] || URDU_FONTS.nastaliq;
  const u = Math.min(W, H) / 1000, f = { ...tp.f, ...(title.f || {}) };
  const pos = posOf(title, tp), x = pos.x * W, y = pos.y * H, sc = title.scale ?? 1;
  const anim = title.anim || tp.anim, enter = clamp(local / 0.45), exit = clamp((dur - local) / 0.3);
  let a = 1, s = 1, dx = 0, dy = 0;
  if (anim === "pop") { s = 0.6 + 0.4 * easeOutBack(enter); a = clamp(local / 0.12); }
  else if (anim === "fade") a = clamp(local / 0.3);
  else if (anim === "up") { dy = (1 - easeOutCubic(enter)) * 90 * u; a = clamp(local / 0.25); }
  else if (anim === "zoom") { s = 1.9 - 0.9 * easeOutCubic(enter); a = clamp(local / 0.2); }
  else if (anim === "slide") { dx = -(1 - easeOutCubic(enter)) * W * 0.6; a = clamp(local / 0.2); }
  a *= exit;
  if (anim === "pop") s *= 0.92 + 0.08 * exit;
  ctx.save();
  ctx.globalAlpha *= a * (opts.alphaMul ?? 1);
  ctx.translate(x + dx, y + dy);
  if (title.rot) ctx.rotate((title.rot * Math.PI) / 180);
  ctx.scale(u * sc * s, u * sc * s);
  tp.draw(ctx, f, { t: local, dur, acc: title.accent || tp.accent, font: title.font });
  ctx.restore();
}

/** Selection box of a title (centre, size and angle in pixels), for the dashed outline and for dragging. */
export function titleBox(W, H, title) {
  const tp = getTitleTemplate(title.tpl), u = Math.min(W, H) / 1000, sc = (title.scale ?? 1) * u;
  const pos = posOf(title, tp);
  return { cx: pos.x * W, cy: pos.y * H, w: (tp.w + 60) * sc, h: (tp.h + 60) * sc, rot: ((title.rot || 0) * Math.PI) / 180 };
}
export function drawSelectionBox(ctx, W, H, title) {
  const b = titleBox(W, H, title), lw = Math.max(3, Math.min(W, H) / 220);
  ctx.save(); ctx.translate(b.cx, b.cy); ctx.rotate(b.rot);
  ctx.strokeStyle = "#ffb703"; ctx.lineWidth = lw; ctx.setLineDash([lw * 3, lw * 2]); ctx.strokeRect(-b.w / 2, -b.h / 2, b.w, b.h);
  ctx.setLineDash([]); ctx.fillStyle = "#ffb703";
  for (const [sx, sy] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) ctx.fillRect(sx * b.w / 2 - lw * 1.4, sy * b.h / 2 - lw * 1.4, lw * 2.8, lw * 2.8);
  ctx.restore();
}
/** Is the point (px, py) inside the title's box? */
export function hitTitle(W, H, title, px, py) {
  const b = titleBox(W, H, title), dx = px - b.cx, dy = py - b.cy, c = Math.cos(-b.rot), s = Math.sin(-b.rot);
  const lx = dx * c - dy * s, ly = dx * s + dy * c;
  return Math.abs(lx) <= b.w / 2 && Math.abs(ly) <= b.h / 2;
}

/** A title with its default texts, for gallery thumbnails. */
export function drawTitleThumb(ctx, w, h, tp, local, accent, urduFont) {
  if (tp.page) drawPage(ctx, w, h, { tpl: tp.id, start: 0, end: tp.dur, bg: "doodle" }, local, null);
  const k = Math.min((w * 0.86) / (tp.w + 40), (h * 0.8) / (tp.h + 40));     // fit in the thumbnail
  const title = { tpl: tp.id, start: 0, end: tp.dur, x: 0.5, y: 0.5, scale: k * 1000 / Math.min(w, h), accent: accent || null, anim: tp.anim, f: {} };
  drawTitle(ctx, w, h, title, Math.min(local, tp.dur - 0.01), { urduFont });
}

/** Numbers found in the talk (for "Find numbers in my talk"). Returns [{value, line}]. */
export function findNumbers(text) {
  const t = String(text || "").replace(/[٠-٩]/g, (d) => d.charCodeAt(0) - 0x0660).replace(/[۰-۹]/g, (d) => d.charCodeAt(0) - 0x06f0);
  const out = [];
  for (const m of t.matchAll(/(\d[\d,]*\.?\d*)\s*(%|percent|lakh|crore|hazaar|rs|rupay|rupees)?/gi)) out.push((m[1] + (m[2] ? (m[2] === "%" ? "%" : " " + m[2]) : "")).trim());
  return out;
}


// ---------- full-page backgrounds ----------
function rng(seed) { let a = seed >>> 0; return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

/** One doodle, centred on (0,0), about `s` big. */
function doodle(c, kind, s) {
  c.beginPath();
  if (kind === 0) { for (let a = 0; a < Math.PI * 7; a += 0.2) { const r = (a / (Math.PI * 7)) * s; a ? c.lineTo(Math.cos(a) * r, Math.sin(a) * r) : c.moveTo(0, 0); } }   // spiral
  else if (kind === 1) { for (let i = 0; i <= 6; i++) { const x = (i / 6 - 0.5) * s * 1.6, y = (i % 2 ? 0.35 : -0.35) * s; i ? c.lineTo(x, y) : c.moveTo(x, y); } }              // zigzag
  else if (kind === 2) { for (let i = 0; i <= 24; i++) { const x = (i / 24 - 0.5) * s * 1.8, y = Math.sin(i / 24 * Math.PI * 4) * s * 0.28; i ? c.lineTo(x, y) : c.moveTo(x, y); } } // squiggle
  else if (kind === 3) c.arc(0, 0, s * 0.45, 0, Math.PI * 2);                                                                                                                  // ring
  else if (kind === 4) { c.moveTo(-s * 0.4, 0); c.lineTo(s * 0.4, 0); c.moveTo(0, -s * 0.4); c.lineTo(0, s * 0.4); }                                                            // plus
  else { for (let i = 0; i < 3; i++) { c.moveTo(-s * 0.5 + i * s * 0.5 + s * 0.08, 0); c.arc(-s * 0.5 + i * s * 0.5, 0, s * 0.08, 0, Math.PI * 2); } }                          // dots
  c.stroke();
}

const _blurCanvas = typeof document !== "undefined" ? document.createElement("canvas") : null;

/**
 * The background of a full-page title, over the whole picture. `frame` is the video picture (for the blurred background).
 * The page fades / wipes / opens in, and fades out at the end.
 */
export function drawPage(ctx, W, H, title, t, frame) {
  const local = t - title.start, dur = title.end - title.start;
  if (local < 0 || local > dur) return;
  const u = Math.min(W, H) / 1000, bg = title.bg || "doodle", anim = title.pageAnim || "fade";
  const p = easeOutCubic(clamp(local / 0.4)), out = clamp((dur - local) / 0.3);
  ctx.save();
  ctx.globalAlpha *= out;
  if (anim === "fade") ctx.globalAlpha *= p;
  else if (anim === "wipe") { ctx.beginPath(); ctx.rect(W * (1 - p), 0, W * p + 1, H); ctx.clip(); }
  else if (anim === "circle") { ctx.beginPath(); ctx.arc(W / 2, H * 0.45, p * Math.hypot(W, H) * 0.6, 0, Math.PI * 2); ctx.clip(); }

  const fillLinear = (c0, c1) => { const g = ctx.createLinearGradient(0, 0, W, H); g.addColorStop(0, c0); g.addColorStop(1, c1); ctx.fillStyle = g; ctx.fillRect(0, 0, W, H); };
  if (bg === "doodle") {
    ctx.fillStyle = "#0e1118"; ctx.fillRect(0, 0, W, H);
    const r = rng(7), n = 44, s0 = 70 * u;
    ctx.lineCap = "round"; ctx.lineJoin = "round";
    for (let i = 0; i < n; i++) {
      const x = r() * W, y0 = r() * H, kind = Math.floor(r() * 6), size = s0 * (0.7 + r() * 0.9), rot = r() * 6.28, spin = (r() - 0.5) * 0.5, a = 0.07 + r() * 0.07, ph = r() * 6.28;
      ctx.save(); ctx.translate(x, y0 + Math.sin(t * 0.8 + ph) * 14 * u); ctx.rotate(rot + t * spin);
      ctx.strokeStyle = `rgba(255,255,255,${a})`; ctx.lineWidth = Math.max(2, size * 0.09); doodle(ctx, kind, size); ctx.restore();
    }
    const g = ctx.createRadialGradient(W / 2, H * 0.42, 0, W / 2, H * 0.42, Math.max(W, H) * 0.7); g.addColorStop(0, "rgba(0,0,0,0)"); g.addColorStop(1, "rgba(0,0,0,0.45)"); ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  } else if (bg === "grid") {
    ctx.fillStyle = "#0a0f1e"; ctx.fillRect(0, 0, W, H);
    const step = 90 * u, off = (t * 18 * u) % step;
    ctx.strokeStyle = "rgba(80,140,255,0.16)"; ctx.lineWidth = Math.max(1.5, 2 * u);
    for (let x = -step + off; x < W + step; x += step) { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, H); ctx.stroke(); }
    for (let y = -step + off; y < H + step; y += step) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(W, y); ctx.stroke(); }
    const g = ctx.createRadialGradient(W / 2, H * 0.42, 0, W / 2, H * 0.42, Math.max(W, H) * 0.65); g.addColorStop(0, "rgba(40,90,220,0.25)"); g.addColorStop(1, "rgba(0,0,0,0.6)"); ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  } else if (bg === "rays") {
    ctx.fillStyle = "#10131c"; ctx.fillRect(0, 0, W, H);
    const cx = W / 2, cy = H * 0.42, R = Math.hypot(W, H);
    for (let i = 0; i < 16; i++) {
      const a0 = t * 0.12 + (i * Math.PI * 2) / 16, a1 = a0 + Math.PI / 16;
      ctx.fillStyle = "rgba(255,255,255,0.06)"; ctx.beginPath(); ctx.moveTo(cx, cy); ctx.arc(cx, cy, R, a0, a1); ctx.closePath(); ctx.fill();
    }
    const g = ctx.createRadialGradient(cx, cy, 0, cx, cy, Math.max(W, H) * 0.6); g.addColorStop(0, "rgba(255,200,80,0.18)"); g.addColorStop(1, "rgba(0,0,0,0.5)"); ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  } else if (bg === "midnight") fillLinear("#0f172a", "#40206e");
  else if (bg === "sunset") fillLinear("#ff6b57", "#7c2bd1");
  else if (bg === "ocean") fillLinear("#0ea5e9", "#0b2a5b");
  else if (bg === "solid") { ctx.fillStyle = title.bgColor || "#14161c"; ctx.fillRect(0, 0, W, H); }
  else if (bg === "blur") {
    if (frame && _blurCanvas) {                                  // a tiny copy stretched back up looks like a soft blur
      const sw = 48, sh = Math.max(2, Math.round((48 * H) / W));
      if (_blurCanvas.width !== sw || _blurCanvas.height !== sh) { _blurCanvas.width = sw; _blurCanvas.height = sh; }
      const bc = _blurCanvas.getContext("2d"); bc.drawImage(frame, 0, 0, sw, sh);
      ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = "high"; ctx.drawImage(_blurCanvas, 0, 0, W, H);
    } else { ctx.fillStyle = "#222"; ctx.fillRect(0, 0, W, H); }
    ctx.fillStyle = "rgba(0,0,0,0.5)"; ctx.fillRect(0, 0, W, H);
  }
  ctx.restore();
}
