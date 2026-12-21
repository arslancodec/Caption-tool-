import { getStatus, apiMode, getBrowserKey, setBrowserKey } from "./api.js";
import { transcribeVideo } from "./transcribe.js";
import { StoppedError } from "./audio.js";
import { groupWords } from "./group.js";
import { romanize } from "./romanize.js";
import { lineAt, DEFAULT_STYLE, FONTS, URDU_FONTS, COLORS } from "./render.js";
import { ensureUrduFonts, ensureDisplayFonts } from "./fonts.js";
import { drawCaption, prepareLine, sampleLine, SAMPLE_LOOP, SAMPLE_FREEZE, TEMPLATES, CATEGORIES, VARIANTS, getTemplate, isAnimated, isBehind } from "./captions.js";
import { ensureSubject, subjectState, onSubjectState, subjectQuality, setSubjectQuality, getMask, makeForeground, invalidateMask } from "./subject.js";
import * as store from "./store.js";
import { toSrt, downloadBlob } from "./srt.js";
import { exportVideo, askSaveHandle } from "./export.js";
import { icon, paintIcons } from "./ui.js";
import { createTimeline } from "./timeline.js";
import { TITLE_TEMPLATES, TITLE_CATEGORIES, getTitleTemplate, drawTitleThumb, drawSelectionBox, hitTitle, findNumbers, ACCENTS, TITLE_FONTS, TITLE_ANIMS, isPageTitle, PAGE_BACKGROUNDS, PAGE_ANIMS } from "./titles.js";
import { drawOverlays } from "./compose.js";
import { computePeaks } from "./wave.js";

const $ = (id) => document.getElementById(id);
const video = $("video"), overlay = $("overlay"), octx = overlay.getContext("2d");
let abort = null, busyKind = null;            // busyKind: "generate" | "fill" | "export" | null
let currentFile = null, objectUrl = null, peaksToken = 0;
let selectedId = null, forceGenerate = false, selectedTitleId = null, suppressClick = false;
const savedStyle = store.loadStyle();
let style = { ...DEFAULT_STYLE, accent: "auto", ...(savedStyle || {}) };
if (!style.template) style.template = savedStyle ? "classic-" + (savedStyle.look || "outline") : "pulse";   // new users start with word highlighting
const HEX = /^#[0-9a-f]{6}$/i;

const busy = () => abort !== null;
// subtitle language: "roman" (Roman Urdu) or "urdu" (the original Urdu script)
const lang = () => (store.getMeta().lang === "urdu" ? "urdu" : "roman");
const field = () => (lang() === "urdu" ? "urdu" : "roman");
const textOf = (l) => l[field()] || "";
const tenth = (t) => { const s = Math.floor(Math.max(0, t || 0) * 10) / 10; return `${Math.floor(s / 60)}:${(s % 60).toFixed(1).padStart(4, "0")}`; };
const clock = (t) => `${Math.floor(Math.max(0, t || 0) / 60)}:${String(Math.floor(Math.max(0, t || 0) % 60)).padStart(2, "0")}`;
const fillRange = (el) => el.style.setProperty("--p", `${((el.value - el.min) / (el.max - el.min)) * 100}%`);
paintIcons();

// ---------- messages ----------
function showErr(msg) { $("err").hidden = !msg; $("errText").textContent = msg || ""; }
$("errClose").addEventListener("click", () => showErr(""));
let toastTimer = null;
function toast(msg) {
  $("toast").textContent = msg; $("toast").hidden = false;
  clearTimeout(toastTimer); toastTimer = setTimeout(() => { $("toast").hidden = true; }, 3200);
}

// ---------- header status chip ----------
let keyState = "checking", saving = false, savingTimer = null;
function updateStatus() {
  const chip = $("statusChip");
  chip.classList.remove("ok", "bad", "saving");
  chip.style.cursor = apiMode() === "browser" ? "pointer" : "";
  let text = "Checking…";
  if (keyState === "offline") { chip.classList.add("bad"); text = "Server offline"; }
  else if (keyState === "missing") { chip.classList.add("bad"); text = apiMode() === "browser" ? "Add Groq key" : "API key missing"; }
  else if (keyState === "ok") {
    if (saving) { chip.classList.add("saving"); text = "Saving…"; }
    else { chip.classList.add("ok"); text = store.getLines().length ? "Saved" : "Groq connected"; }
  }
  $("statusText").textContent = text;
}
function markSaving() {
  saving = true; updateStatus();
  clearTimeout(savingTimer); savingTimer = setTimeout(() => { saving = false; updateStatus(); }, 900);
}
async function checkKey() {
  try {
    const st = await getStatus();
    keyState = st.key_set ? "ok" : "missing";
    const b = $("keyBanner");
    b.hidden = st.key_set;
    if (!st.key_set) {
      b.textContent = "";
      if (st.mode === "browser") {
        b.append("To make subtitles, add your own free Groq key. It stays in this browser. ");
        const btn = document.createElement("button"); btn.className = "btn ghost sm"; btn.textContent = "Add Groq key"; btn.onclick = openKeyModal;
        b.append(btn);
      } else b.textContent = "GROQ_API_KEY is missing. Copy .env.example to .env, put your Groq key in it, and restart the server.";
    }
  } catch (e) { keyState = "offline"; showErr(e.message); }
  updateStatus();
}
checkKey();

// ---------- the key dialog (when the page is hosted as plain files) ----------
function openKeyModal() {
  if (apiMode() !== "browser") return;
  $("keyInput").value = getBrowserKey();
  $("keyModal").hidden = false;
  setTimeout(() => $("keyInput").focus(), 50);
}
$("statusChip").addEventListener("click", openKeyModal);
$("keyCancel").addEventListener("click", () => { $("keyModal").hidden = true; });
$("keySave").addEventListener("click", () => {
  const v = $("keyInput").value.trim();
  if (v && !/^gsk_/i.test(v) && !confirm("This does not look like a Groq key (they start with gsk_). Save it anyway?")) return;
  setBrowserKey(v); $("keyModal").hidden = true; checkKey(); toast(v ? "Key saved in this browser." : "Key removed.");
});
$("keyClear").addEventListener("click", () => { setBrowserKey(""); $("keyInput").value = ""; $("keyModal").hidden = true; checkKey(); toast("Key removed."); });
$("keyInput").addEventListener("keydown", (e) => { if (e.key === "Enter") $("keySave").click(); });

// ---------- which panel is in the side column ----------
function renderSide() {
  const hasLines = store.getLines().length > 0;
  const view = busyKind === "generate" ? "progress" : hasLines && !forceGenerate ? "editor" : "generate";
  $("viewGenerate").hidden = view !== "generate";
  $("viewProgress").hidden = view !== "progress";
  $("viewEditor").hidden = view !== "editor";
  $("backToEditor").hidden = !(hasLines && forceGenerate);
  $("genHint").textContent = currentFile ? "Only the sound of this video is sent to Groq." : "Choose a video first. Only its sound is sent to Groq.";
}
function openTab(paneId) {
  setTimeout(() => drawPreview(true), 0);                 // the selection box of a title only shows on the Titles tab
  document.querySelectorAll(".tab").forEach((t) => t.classList.toggle("on", t.dataset.pane === paneId));
  document.querySelectorAll(".pane").forEach((p) => p.classList.toggle("on", p.id === paneId));
}
document.querySelectorAll(".tab").forEach((t) => t.addEventListener("click", () => openTab(t.dataset.pane)));

// ---------- timeline ----------
const tl = createTimeline({
  scroll: $("tlScroll"), content: $("tlContent"), ruler: $("tlRuler"), track: $("tlTrack"),
  wave: $("tlWave"), playhead: $("playhead"), zoom: $("zoom"),
  getLines: () => store.getLines(),
  getText: (l) => textOf(l),
  getDuration: () => video.duration,
  onSeek: (t) => { video.currentTime = t; },
  onBlock: (id) => select(id, { seek: true }),
  getWords: (l) => prepareLine(l, field()).words,
  onWordMove: (id, idx, t) => moveWord(id, idx, t),
  onWordEnd: () => { wordDragId = null; },
  titlesEl: $("tlTitles"),
  getTitles: () => store.getTitles(),
  getTitleName: (t) => getTitleTemplate(t.tpl).name,
  isPageTitle: (t) => isPageTitle(t),
  onTitleSelect: (id) => selectTitle(id),
  onTitleDrag: (id, start, end) => store.updateTitle(id, { start, end }, "tdrag", true),
});

// Words view: dragging the left edge of a word changes when it starts (word-by-word captions follow it).
let wordDragId = null;
function moveWord(lineId, idx, t) {
  const l = store.getLines().find((x) => x.id === lineId);
  if (!l) return;
  const pl = prepareLine(l, field()), n = pl.words.length;
  if (idx <= 0 || idx >= n) return;
  const dur = Math.max(0.1, l.end - l.start);
  const starts = pl.words.map((w) => (w.s - l.start) / dur);
  const lo = starts[idx - 1] + 0.02, hi = (idx + 1 < n ? starts[idx + 1] : 1) - 0.02;
  if (hi <= lo) return;
  starts[idx] = Math.min(hi, Math.max(lo, (t - l.start) / dur));
  const newStep = wordDragId !== lineId;                 // one undo step per drag
  wordDragId = lineId;
  store.setWf(lineId, starts.map((f) => Math.round(f * 1000) / 1000), newStep);
}
document.querySelectorAll("#tlMode button").forEach((b) => b.addEventListener("click", () => {
  tl.setMode(b.dataset.mode);
  document.querySelectorAll("#tlMode button").forEach((x) => x.classList.toggle("on", x === b));
  $("tlHint").textContent = b.dataset.mode === "words" ? "Drag the left edge of a word to change when it is highlighted. Zoom in for more room." : "";
}));
$("zoom").addEventListener("input", () => fillRange($("zoom")));

// ---------- video + preview ----------
let lastSig = "";
function drawPreview(force) {
  const t = video.currentTime || 0, W = overlay.width, H = overlay.height;
  const l = lineAt(store.getLines(), t);
  const text = l ? textOf(l) : "";
  const titles = store.getTitles();
  const act = titles.filter((x) => t >= x.start && t < x.end);
  const sel = store.getTitles().find((x) => x.id === selectedTitleId);
  const showSel = !!sel && titlesTabActive() && t >= sel.start && t < sel.end;
  const anim = isAnimated(style.template) || act.length > 0;          // animated things change with every frame
  const sig = `${W}x${H}|${l ? l.id : ""}|${text}|${anim ? Math.round(t * 40) : 0}|${JSON.stringify(style)}|${lang()}|${subjectState()}|${video.readyState >= 2 ? 1 : 0}|${JSON.stringify(act)}|${showSel ? sel.id : 0}`;
  if (!force && sig === lastSig) return;
  lastSig = sig;
  octx.clearRect(0, 0, W, H);
  const line = l && text.trim() ? prepareLine(l, field()) : null;
  if (line || act.length) drawOverlays(octx, W, H, t, { line, style, titles, fgFor: () => previewForeground(W, H, t), frame: video });
  if (showSel) drawSelectionBox(octx, W, H, sel);
}
// the person cut out of the current video frame (for "behind subject" templates)
const fgCanvas = document.createElement("canvas");
function previewForeground(W, H, t) {
  if (subjectState() !== "ready" || video.readyState < 2) return undefined;
  const mask = getMask(video, W, H, t, video.paused ? 0.0005 : 0.09);      // while playing, refresh about 11 times a second
  return mask ? makeForeground(fgCanvas, video, mask, W, H) : undefined;
}
function fitOverlay() {
  if (!video.videoWidth) return;
  overlay.width = video.videoWidth; overlay.height = video.videoHeight;   // same pixels as the export
  overlay.style.width = video.clientWidth + "px"; overlay.style.height = video.clientHeight + "px";
  overlay.style.left = video.offsetLeft + "px"; overlay.style.top = video.offsetTop + "px";
  drawPreview(true);
}
new ResizeObserver(fitOverlay).observe(video);

function isEditing() {
  const a = document.activeElement;
  return !!(a && /^(TEXTAREA|INPUT)$/.test(a.tagName) && a.closest(".line.sel"));
}
let lastTime = "";
function tick() {
  drawPreview(false);
  const d = video.duration;
  if (d) {
    const s = `${tenth(video.currentTime)}|${tenth(d)}`;
    if (s !== lastTime) { lastTime = s; $("timeText").innerHTML = `<b>${tenth(video.currentTime)}</b> <i>/ ${tenth(d)}</i>`; }
    tl.update(video.currentTime, !video.paused);
  }
  const l = lineAt(store.getLines(), video.currentTime || 0);
  if (l && l.id !== selectedId && !isEditing()) select(l.id);
  requestAnimationFrame(tick);
}
requestAnimationFrame(tick);

video.addEventListener("loadedmetadata", () => {
  $("empty").hidden = true; $("stageBox").hidden = false; $("transport").hidden = false; $("play").disabled = false;
  $("fileInfo").hidden = false; $("fileDur").textContent = clock(video.duration);
  $("tlEmpty").hidden = true; $("tlScroll").hidden = false; $("zoomBox").hidden = false; $("tlMode").hidden = false;
  $("videoErr").hidden = true;
  requestAnimationFrame(() => { fitOverlay(); tl.reset(); fillRange($("zoom")); });
});
video.addEventListener("error", () => {
  $("videoErr").hidden = false;
  $("videoErr").textContent = "This browser cannot play this video, so there is no preview. You can still try making subtitles.";
});
video.addEventListener("seeked", () => drawPreview(true));       // the new frame has arrived: draw with its person cut-out
video.addEventListener("play", () => { $("play").innerHTML = icon("pause", 22); });
video.addEventListener("pause", () => { $("play").innerHTML = icon("play", 22); });
$("play").addEventListener("click", () => (video.paused ? video.play() : video.pause()));
video.addEventListener("click", () => { if (suppressClick) { suppressClick = false; return; } $("play").click(); });
$("prevSub").addEventListener("click", () => {
  const t = video.currentTime;
  const prev = store.getLines().filter((l) => l.start < t - 0.4).pop();
  if (prev) select(prev.id, { seek: true }); else video.currentTime = 0;
});
$("nextSub").addEventListener("click", () => {
  const next = store.getLines().find((l) => l.start > video.currentTime + 0.05);
  if (next) select(next.id, { seek: true });
});
$("mute").addEventListener("click", () => {
  video.muted = !video.muted;
  $("mute").innerHTML = icon(video.muted ? "volumeOff" : "volume", 18);
});
$("fullscreen").addEventListener("click", () => {
  if (document.fullscreenElement) document.exitFullscreen(); else $("stageBox").requestFullscreen?.();
});
document.addEventListener("fullscreenchange", () => setTimeout(fitOverlay, 50));

document.addEventListener("keydown", (e) => {
  const a = document.activeElement;
  const typing = a && /^(INPUT|TEXTAREA)$/.test(a.tagName) && a.type !== "range" && a.type !== "color";
  if (typing || !currentFile) return;
  if (e.code === "Delete" && selectedTitleId != null && titlesTabActive()) { e.preventDefault(); store.removeTitle(selectedTitleId); }
  else if (e.code === "Space") { e.preventDefault(); $("play").click(); }
  else if (e.code === "ArrowLeft") { e.preventDefault(); video.currentTime = Math.max(0, video.currentTime - (e.shiftKey ? 5 : 1)); }
  else if (e.code === "ArrowRight") { e.preventDefault(); video.currentTime = Math.min(video.duration, video.currentTime + (e.shiftKey ? 5 : 1)); }
  else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z") { e.preventDefault(); store.undo(); }
});

// ---------- style controls ----------
function drawThumb(canvas, tpl, t) {
  const x = canvas.getContext("2d"), w = canvas.width, h = canvas.height;
  const g = x.createLinearGradient(0, 0, w, h);
  g.addColorStop(0, "#6b4a3f"); g.addColorStop(0.5, "#3d4350"); g.addColorStop(1, "#1f5a63");
  x.fillStyle = g; x.fillRect(0, 0, w, h);
  const r = x.createRadialGradient(w * 0.5, h * 0.3, 4, w * 0.5, h * 0.3, h);
  r.addColorStop(0, "rgba(255,255,255,0.2)"); r.addColorStop(1, "rgba(255,255,255,0)");
  x.fillStyle = r; x.fillRect(0, 0, w, h);
  const mine = tpl.id === style.template;              // your colour choices show on the selected template only
  const fg = tpl.layout === "behind" ? (c) => drawSilhouette(c, w, h) : undefined;     // a stand-in person
  drawCaption(x, w, h, sampleLine(lang() === "urdu"), t, {
    ...style, template: tpl.id, size: tpl.layout === "stack" ? 15 : 12, bottom: tpl.layout === "stack" ? 20 : 28, accent: mine ? style.accent : "auto", color: mine ? style.color : "auto",
  }, fg);
}
function drawSilhouette(c, w, h) {
  const g = c.createLinearGradient(0, h * 0.3, 0, h);
  g.addColorStop(0, "#2d313c"); g.addColorStop(1, "#14161c");
  c.fillStyle = g;
  c.beginPath(); c.arc(w * 0.5, h * 0.43, h * 0.17, 0, Math.PI * 2); c.fill();                       // head
  c.beginPath(); c.ellipse(w * 0.5, h * 1.04, w * 0.3, h * 0.46, 0, Math.PI, 0); c.fill();           // shoulders
}
const freezeFor = (tpl) => tpl.freeze ?? (tpl.layout === "behind" ? 2.4 : SAMPLE_FREEZE);
let hoverTimer = null, tplCat = "All";
function buildTemplateFilter() {
  const box = $("tplFilter");
  box.innerHTML = "";
  for (const cat of ["All", ...CATEGORIES]) {
    const n = cat === "All" ? TEMPLATES.length : TEMPLATES.filter((t) => t.cat === cat).length;
    const b = document.createElement("button");
    b.className = "chip" + (tplCat === cat ? " on" : "");
    b.textContent = `${cat} ${n}`;
    b.addEventListener("click", () => { tplCat = cat; buildTemplates(); });
    box.append(b);
  }
}
function buildTemplates() {
  clearInterval(hoverTimer);
  buildTemplateFilter();
  const box = $("templates");
  box.innerHTML = "";
  for (const cat of CATEGORIES) {
    if (tplCat !== "All" && tplCat !== cat) continue;
    const items = TEMPLATES.filter((t) => t.cat === cat);
    if (!items.length) continue;
    const head = document.createElement("div"); head.className = "tplcat"; head.textContent = cat;
    const grid = document.createElement("div"); grid.className = "tpls";
    for (const tpl of items) {
      const b = document.createElement("button");
      b.className = "tpl" + (style.template === tpl.id ? " on" : ""); b.title = tpl.name;
      const c = document.createElement("canvas"); c.width = 320; c.height = 180;
      drawThumb(c, tpl, freezeFor(tpl));
      const label = document.createElement("span"); label.className = "tname"; label.textContent = tpl.name;
      b.append(c, label);
      if (tpl.kind === "dynamic") {
        const tag = document.createElement("i"); tag.className = "tag"; tag.textContent = "Animated"; b.append(tag);
        b.addEventListener("mouseenter", () => {
          clearInterval(hoverTimer);
          const t0 = performance.now();
          hoverTimer = setInterval(() => drawThumb(c, tpl, ((performance.now() - t0) / 1000) % SAMPLE_LOOP), 33);
        });
        b.addEventListener("mouseleave", () => { clearInterval(hoverTimer); drawThumb(c, tpl, freezeFor(tpl)); });
      }
      b.addEventListener("click", () => { clearInterval(hoverTimer); style.template = tpl.id; if (tpl.kind === "classic") style.look = tpl.look; styleChanged(); });
      grid.append(b);
    }
    if (cat === "Behind subject") {
      const note = document.createElement("div"); note.className = "tplnote";
      note.textContent = "Uses AI on your computer to find the person in every frame, so big words can sit behind them. A small model downloads the first time.";
      box.append(head, note, grid);
    } else box.append(head, grid);
  }
}
function updateSubjectUI() {
  const on = isBehind(style.template);
  $("subjectBox").hidden = !on;
  if (!on) return;
  const st = subjectState();
  $("subjectStatus").textContent = { idle: "Not loaded yet", loading: "Loading the detection model…", ready: "Ready", error: "Could not load. It needs internet. Choose another template." }[st];
  $("subjectStatus").className = "subjectstatus " + st;
  document.querySelectorAll("#subjectQ button").forEach((b) => b.classList.toggle("on", b.dataset.q === subjectQuality()));
  const y = Number.isFinite(style.behindY) ? style.behindY : Math.round(getTemplate(style.template).behind.anchorY * 100);
  $("behindY").value = y; $("behindYV").textContent = y + "%"; fillRange($("behindY"));
}
$("behindY").addEventListener("input", () => { style.behindY = Number($("behindY").value); store.saveStyle(style); updateSubjectUI(); drawPreview(true); });
onSubjectState(() => { updateSubjectUI(); drawPreview(true); });
$("subjectQ").addEventListener("click", (e) => {
  const b = e.target.closest("button");
  if (!b) return;
  setSubjectQuality(b.dataset.q); updateSubjectUI(); ensureSubject();
});
function buildVariants() {
  const dyn = isAnimated(style.template);
  $("variantsBox").hidden = !dyn;
  $("variants").innerHTML = "";
  for (const v of VARIANTS) {
    const b = document.createElement("button");
    const on = v.value === "auto" ? !HEX.test(style.accent) : style.accent === v.value;
    b.className = "chip" + (on ? " on" : "");
    b.innerHTML = (v.dot ? `<i style="background:${v.dot}"></i>` : `<i class="orig"></i>`) + v.name;
    b.addEventListener("click", () => { style.accent = v.value; styleChanged(); });
    $("variants").append(b);
  }
}

// ---------- my presets ----------
const PRESET_KEY = "rus:presets";
const loadPresets = () => { try { return JSON.parse(localStorage.getItem(PRESET_KEY) || "[]"); } catch { return []; } };
const savePresets = (list) => { try { localStorage.setItem(PRESET_KEY, JSON.stringify(list)); } catch { /* ignore */ } };
function buildPresets() {
  const list = loadPresets(), box = $("presets");
  box.innerHTML = "";
  if (!list.length) { box.innerHTML = '<span class="fhint">Save the current template, colors and size to reuse them later.</span>'; return; }
  list.forEach((p, i) => {
    const row = document.createElement("div"); row.className = "preset";
    const use = document.createElement("button"); use.className = "presetuse"; use.textContent = p.name; use.title = `Template: ${getTemplate(p.style.template).name}`;
    use.onclick = () => { Object.assign(style, p.style); styleChanged(); toast(`Applied “${p.name}”.`); };
    const del = document.createElement("button"); del.className = "iconbtn"; del.textContent = "×"; del.title = "Delete preset";
    del.onclick = () => { const l = loadPresets(); l.splice(i, 1); savePresets(l); buildPresets(); };
    row.append(use, del); box.append(row);
  });
}
$("savePreset").addEventListener("click", () => {
  const name = $("presetName").value.trim() || getTemplate(style.template).name;
  const { template, look, accent, color, size, bottom, font, bold, italic, urduFont } = style;
  const list = loadPresets().filter((p) => p.name !== name);
  list.unshift({ name, style: { template, look, accent, color, size, bottom, font, bold, italic, urduFont } });
  savePresets(list.slice(0, 24)); $("presetName").value = ""; buildPresets(); toast(`Saved preset “${name}”.`);
});

function buildColors() {
  $("colors").innerHTML = "";
  for (const c of COLORS) {
    const b = document.createElement("button");
    b.className = "sw" + (c.value === "auto" ? " auto" : "") + (style.color === c.value ? " on" : "");
    b.title = c.name; b.textContent = c.name;
    if (c.value !== "auto") b.style.background = c.value;
    b.addEventListener("click", () => { style.color = c.value; styleChanged(); });
    $("colors").append(b);
  }
  const custom = !COLORS.some((c) => c.value === style.color);
  $("customColor").parentElement.classList.toggle("on", custom);
  if (/^#[0-9a-f]{6}$/i.test(style.color)) $("customColor").value = style.color;
}
$("customColor").addEventListener("input", () => { style.color = $("customColor").value; styleChanged(); });
function buildFonts() {
  const ur = lang() === "urdu", dyn = isAnimated(style.template);
  $("fontBox").hidden = dyn && !ur;                       // animated templates bring their own Latin font
  $("fontSeg").hidden = dyn;                              // and their own weight and slant
  $("fonts").innerHTML = "";
  const set = ur ? URDU_FONTS : FONTS, prop = ur ? "urduFont" : "font";
  for (const [key, f] of Object.entries(set)) {
    const b = document.createElement("button");
    b.className = "fontbtn" + (style[prop] === key ? " on" : "");
    b.textContent = ur ? `${f.name} · اردو` : f.name;
    b.style.fontFamily = f.stack; b.title = f.name;
    b.addEventListener("click", () => { style[prop] = key; styleChanged(); });
    $("fonts").append(b);
  }
  $("fonts").classList.toggle("two", ur);
  $("bold").classList.toggle("on", !!style.bold);
  $("italic").classList.toggle("on", !!style.italic && !ur);
  $("italic").disabled = ur;
  $("italic").title = ur ? "Italic is not used for Urdu script" : "Italic";
}
$("bold").addEventListener("click", () => { style.bold = !style.bold; styleChanged(); });
$("italic").addEventListener("click", () => { style.italic = !style.italic; styleChanged(); });
function styleChanged(rebuild = true) {
  store.saveStyle(style);
  $("sizeV").textContent = style.size + "%"; $("bottomV").textContent = style.bottom + "%";
  fillRange($("size")); fillRange($("bottom"));
  if (rebuild) { buildTemplates(); buildVariants(); buildColors(); buildFonts(); }
  if (isBehind(style.template) || store.getTitles().some((x) => x.behind && !isPageTitle(x))) ensureSubject();            // loads once, then is ready
  updateSubjectUI();
  drawPreview(true);
}
$("size").value = style.size; $("bottom").value = style.bottom;
$("size").addEventListener("input", () => { style.size = Number($("size").value); styleChanged(false); });
$("bottom").addEventListener("input", () => { style.bottom = Number($("bottom").value); styleChanged(false); });
styleChanged();
buildPresets();
ensureDisplayFonts().then(() => { buildTemplates(); drawPreview(true); });    // template fonts load in the background

// ---------- opening a video ----------
$("file").addEventListener("change", () => { if ($("file").files[0]) openVideo($("file").files[0]); });
function openVideo(file) {
  if (busy()) return;
  if (objectUrl) URL.revokeObjectURL(objectUrl);
  currentFile = file; objectUrl = URL.createObjectURL(file);
  video.src = objectUrl; lastSig = ""; selectedId = null; forceGenerate = false; invalidateMask();
  $("fileName").textContent = file.name; $("fileName").title = file.name;
  $("make").disabled = false;
  showErr("");
  const r = store.openFile(file);
  $("names").value = store.getMeta().names; $("maxWords").value = store.getMeta().maxWords;
  const box = $("restored");
  box.hidden = !r; box.textContent = "";
  if (r) {
    box.append(`Restored your ${r.count} saved subtitles for this video.`);
    const b = document.createElement("button"); b.className = "linkbtn"; b.textContent = "Start over";
    b.onclick = () => { if (confirm("Delete the saved subtitles for this video?")) { store.clearSaved(); store.setLines([]); box.hidden = true; renderSide(); } };
    box.append(b);
  }
  paintLang(); buildFonts(); buildTemplates();
  openTab("paneSubs");
  renderSide();
  // waveform for the timeline (read in the background)
  const token = ++peaksToken;
  tl.setPeaks(null);
  computePeaks(file).then((p) => { if (token === peaksToken) tl.setPeaks(p); });
}
$("names").addEventListener("input", () => store.setMeta({ names: $("names").value }));
$("maxWords").addEventListener("change", () => {
  const v = Math.min(15, Math.max(1, Number($("maxWords").value) || 7));
  $("maxWords").value = v; store.setMeta({ maxWords: v });
});
$("mwDec").addEventListener("click", () => { $("maxWords").value = Math.max(1, (Number($("maxWords").value) || 7) - 1); $("maxWords").dispatchEvent(new Event("change")); });
$("mwInc").addEventListener("click", () => { $("maxWords").value = Math.min(15, (Number($("maxWords").value) || 7) + 1); $("maxWords").dispatchEvent(new Event("change")); });

// drag and drop a video anywhere on the page
window.addEventListener("dragenter", (e) => { e.preventDefault(); document.body.classList.add("dragging"); });
window.addEventListener("dragover", (e) => e.preventDefault());
window.addEventListener("dragleave", (e) => { if (!e.relatedTarget) document.body.classList.remove("dragging"); });
window.addEventListener("drop", (e) => {
  e.preventDefault(); document.body.classList.remove("dragging");
  const f = [...(e.dataTransfer?.files || [])].find((x) => x.type.startsWith("video") || /\.(mp4|mov|m4v|webm|mkv)$/i.test(x.name));
  if (f) openVideo(f); else if (e.dataTransfer?.files.length) showErr("That file is not a video.");
});

// ---------- running jobs ----------
$("stop").addEventListener("click", () => abort?.abort());
$("mStop").addEventListener("click", () => abort?.abort());
$("mDone").addEventListener("click", () => modalClose());

function modalOpen(title) {
  $("mTitle").textContent = title; $("mBar").value = 0; $("mMsg").textContent = "";
  $("mStop").hidden = false; $("mDone").hidden = true; $("modal").hidden = false;
}
function modalProgress(p, msg) { $("mBar").value = p; $("mMsg").textContent = msg; }
function modalDone(title, msg) { $("mTitle").textContent = title; $("mBar").value = 1; $("mMsg").textContent = msg; $("mStop").hidden = true; $("mDone").hidden = false; }
function modalClose() { $("modal").hidden = true; }

async function run(kind, job) {
  showErr(""); abort = new AbortController(); busyKind = kind; setBusy(true); renderSide();
  try { await job(abort.signal); }
  catch (e) {
    modalClose();
    if (e instanceof StoppedError) toast("Stopped.");
    else showErr(e.message);
  } finally { abort = null; busyKind = null; setBusy(false); buildList(); renderSide(); }
}
function setBusy(b) {
  $("make").disabled = b || !currentFile; $("stop").disabled = !b; $("file").disabled = b;
  $("regen").disabled = b; $("addLine").disabled = b; $("fill").disabled = b;
  updateDownloads();
}
function updateDownloads() {
  const any = store.getLines().some((l) => textOf(l).trim());
  $("dlSrt").disabled = !any;
  $("dlVideo").disabled = !(any || store.getTitles().length) || !currentFile || busy();
}

// the three steps shown while generating
const ALL_STEPS = ["extract", "listen", "write"];
function showStep(active, frac = 0, msg = "") {
  const steps = lang() === "urdu" ? ALL_STEPS.slice(0, 2) : ALL_STEPS;      // Urdu needs no Roman Urdu step
  document.querySelector('.step[data-step="write"]').hidden = lang() === "urdu";
  const idx = active === "done" ? steps.length : steps.indexOf(active);
  steps.forEach((n, i) => {
    const el = document.querySelector(`.step[data-step="${n}"]`);
    el.className = "step " + (i < idx ? "done" : i === idx ? "active" : "pending");
    el.querySelector(".smsg").textContent = i === idx ? msg : "";
    if (i === idx) el.querySelector(".sbar").value = frac;
  });
}
const waitMsg = (s) => `Groq is busy. Trying again in ${s} second${s === 1 ? "" : "s"}.`;

$("make").addEventListener("click", () => {
  if (!currentFile) return;
  if (apiMode() === "browser" && !getBrowserKey()) { openKeyModal(); return; }
  if (store.getLines().length && !confirm("This replaces the subtitles you have now, including your edits. Continue?")) return;
  $("restored").hidden = true;
  showStep("extract", 0, "");
  run("generate", async (signal) => {
    const maxChunk = Number(new URLSearchParams(location.search).get("maxchunk")) || undefined; // test hook
    const r = await transcribeVideo(currentFile, {
      signal, maxChunkSec: maxChunk,
      onStage: (text, f, step, sf, wait) => {
        if (wait != null) { showStep(step, sf, waitMsg(wait)); return; }
        const part = text.match(/\(part (\d+) of (\d+)\)/);
        showStep(step, sf, part ? `Part ${part[1]} of ${part[2]}` : "");
      },
    });
    const maxWords = Number($("maxWords").value) || 7;
    const grouped = groupWords(r.words, r.segments, { maxWords });
    if (!grouped.length) throw new Error("No speech was found in this video.");
    const lines = store.setLines(grouped);
    let failed = [];
    if (lang() === "roman") {                  // Urdu subtitles are Whisper's own text, so nothing more to write
      showStep("write", 0, `0 of ${lines.length} lines`);
      ({ failed } = await romanize(lines, {
        names: $("names").value, signal, onWait: (s) => showStep("write", 0, waitMsg(s)),
        onProgress: (f, t) => { showStep("write", f, t); store.refresh(); },
      }));
    }
    store.clearUndo();
    showStep("done");
    forceGenerate = false; openTab("paneSubs");
    if (failed.length) toast(`${failed.length} line(s) could not be written. Use “Write missing lines”.`);
    else toast("Subtitles are ready.");
    selectedId = null; select(store.getLines()[0]?.id, { seek: true });
  });
});

$("regen").addEventListener("click", () => { forceGenerate = true; renderSide(); });
$("backToEditor").addEventListener("click", () => { forceGenerate = false; renderSide(); });

$("fill").addEventListener("click", () => run("fill", async (signal) => {
  if (apiMode() === "browser" && !getBrowserKey()) { openKeyModal(); return; }
  modalOpen("Writing the missing lines");
  const missing = store.getLines().filter((l) => !l.roman.trim());
  const { failed } = await romanize(missing, {
    names: $("names").value, signal, onWait: (s) => modalProgress($("mBar").value, waitMsg(s)),
    onProgress: (f, t) => { modalProgress(f, t); store.refresh(); },
  });
  modalClose();
  toast(failed.length ? `${failed.length} line(s) still could not be written.` : "All lines are written.");
}));

// ---------- the subtitle list ----------
function fitTA(ta) { ta.style.height = "auto"; ta.style.height = ta.scrollHeight + 2 + "px"; }

function select(id, { seek = false, focus = false } = {}) {
  selectedId = id ?? null;
  document.querySelectorAll(".line.sel").forEach((e) => e.classList.remove("sel"));
  const lines = store.getLines();
  const l = lines.find((x) => x.id === id);
  if (l) {
    const row = document.querySelector(`.line[data-id="${id}"]`);
    if (row) {
      row.classList.add("sel");
      const ta = row.querySelector(".roman"); fitTA(ta);
      row.scrollIntoView({ block: "nearest" });
      if (focus) ta.focus();
    }
    if (seek) { video.currentTime = l.start + 0.01; tl.revealTime(l.start); }
  }
  tl.setActive(selectedId);
}

function numInput(value, onChange) {
  const i = document.createElement("input");
  i.type = "number"; i.step = "0.05"; i.min = "0"; i.value = value.toFixed(2); i.title = "Seconds";
  i.addEventListener("change", () => onChange(parseFloat(i.value)));
  return i;
}
function lbtn(iconName, text, title, fn, cls = "") {
  const b = document.createElement("button");
  b.className = "lbtn " + cls; b.title = title; b.innerHTML = icon(iconName, 16) + (text ? `<span>${text}</span>` : ""); b.onclick = (e) => { e.stopPropagation(); fn(); };
  return b;
}

function buildList() {
  const lines = store.getLines();
  const list = $("list");
  list.innerHTML = "";
  const missing = lines.filter((l) => !textOf(l).trim()).length;
  $("subCount").textContent = lines.length;
  $("fill").hidden = !missing || busy() || lang() !== "roman";
  $("undo").disabled = !store.canUndo();
  updateDownloads(); updateStatus(); renderSide(); tl.build();
  if (!lines.length) {
    list.innerHTML = `<div class="nolines">${icon("captions", 30)}<strong>No subtitles yet</strong><span>Press “Add” to type one, or generate them again.</span></div>`;
    return;
  }
  const frag = document.createDocumentFragment();
  lines.forEach((l, i) => {
    const row = document.createElement("div");
    row.className = "line"; row.dataset.id = l.id;

    const time = document.createElement("div"); time.className = "ltime mono"; time.textContent = tenth(l.start);
    const main = document.createElement("div"); main.className = "lmain";

    const f = field(), ur = f === "urdu";
    const rtext = document.createElement("div");
    rtext.className = "rtext" + (ur ? " ur" : "") + (l[f].trim() ? "" : " empty");
    if (ur) rtext.dir = "rtl";
    rtext.textContent = l[f].trim() ? l[f] : (busyKind ? "writing…" : "not written yet");

    const ta = document.createElement("textarea");
    ta.className = "roman" + (ur ? " ur" : ""); ta.rows = 1; ta.value = l[f]; ta.spellcheck = false;
    ta.placeholder = ur ? "Type the Urdu here" : "Type the Roman Urdu here";
    if (ur) ta.dir = "rtl";
    ta.addEventListener("input", () => {
      store.editText(l.id, ta.value.replace(/\n/g, " "), f);
      rtext.textContent = ta.value || "not written yet"; rtext.classList.toggle("empty", !ta.value.trim());
      tl.updateBlock(l.id, ta.value); fitTA(ta);
    });
    ta.addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); ta.blur(); } });

    // the other language, shown underneath for reference
    const second = document.createElement("div");
    if (ur) { second.className = "romansub"; second.textContent = l.roman; }
    else { second.className = "urdu"; second.dir = "rtl"; second.textContent = l.urdu; }

    const ctrl = document.createElement("div"); ctrl.className = "lctrl";
    const gap = document.createElement("span"); gap.className = "gap";
    const to = document.createElement("span"); to.className = "to"; to.textContent = "to";
    const join = lbtn("join", "Join", "Join with the next subtitle", () => store.joinWithNext(l.id));
    join.disabled = i === lines.length - 1;
    ctrl.append(
      numInput(l.start, (v) => store.editTime(l.id, "start", v)), to, numInput(l.end, (v) => store.editTime(l.id, "end", v)), gap,
      lbtn("split", "Split", "Split at the text cursor", () => { if (!store.splitLine(l.id, ta.selectionStart, f)) toast("A subtitle needs at least 2 words to be split."); }),
      join,
      lbtn("trash", "", "Delete this subtitle", () => store.removeLine(l.id), "danger"),
    );

    main.append(rtext, ta, second, ctrl);
    row.append(time, main);
    row.addEventListener("click", () => { if (!row.classList.contains("sel")) select(l.id, { seek: true, focus: true }); });
    frag.append(row);
  });
  list.append(frag);
  if (selectedId != null && lines.some((l) => l.id === selectedId)) select(selectedId);
  else { selectedId = null; tl.setActive(null); }
}

store.subscribe((kind) => {
  markSaving();
  if (kind === "titles" || kind === "titlesLight") { onTitlesChanged(kind === "titles"); $("undo").disabled = !store.canUndo(); return; }
  if (kind === "structure") { buildList(); onTitlesChanged(true); }
  else updateDownloads();
  $("undo").disabled = !store.canUndo();
  drawPreview(true);
});

$("undo").addEventListener("click", () => store.undo());
$("addLine").addEventListener("click", () => {
  if (!currentFile) return;
  const id = store.addLine(video.currentTime || 0);
  select(id, { seek: true, focus: true });
});

// ---------- exports ----------
$("dlSrt").addEventListener("click", () => {
  const base = (currentFile?.name || "subtitles").replace(/\.[^.]+$/, "");
  downloadBlob(new Blob(["﻿" + toSrt(store.getLines().map((l) => ({ start: l.start, end: l.end, text: textOf(l) })))], { type: "text/plain;charset=utf-8" }), base + ".srt");
  toast("Subtitle file downloaded.");
});
$("dlVideo").addEventListener("click", async () => {
  const base = currentFile.name.replace(/\.[^.]+$/, "");
  const name = `${base} (Roman Urdu).mp4`;
  let handle;
  try { handle = await askSaveHandle(name); } catch { return; }          // you pressed Cancel in the save window
  const lines = store.getLines().map((l) => prepareLine(l, field()));   // export what is on screen now
  run("export", async (signal) => {
    modalOpen("Exporting your video");
    await ensureDisplayFonts();
    if (lang() === "urdu") await ensureUrduFonts();
    const blob = await exportVideo(currentFile, lines, { ...style }, {
      signal, handle, titles: store.getTitles().map((x) => JSON.parse(JSON.stringify(x))), onProgress: (p) => modalProgress(p, `${Math.round(p * 100)}%. Keep this tab open.`),
      onRetry: (n, soft) => modalProgress(0, soft ? "The video encoder failed. Trying again with the slower software encoder…" : "The video encoder failed. Trying again…"),
    });
    if (blob) downloadBlob(blob, name);
    modalDone("Your video is ready", handle ? "Saved to the place you chose." : "Check your Downloads folder.");
  });
});


// ---------- titles ----------
const titleName = (t) => getTitleTemplate(t.tpl).name;
const fmtT = (t) => { const v = Math.max(0, t); return `${Math.floor(v / 60)}:${(v % 60).toFixed(1).padStart(4, "0")}`; };
const titlesTabActive = () => $("tabTitles").classList.contains("on");
const selectedTitle = () => store.getTitles().find((x) => x.id === selectedTitleId) || null;
const r2 = (v) => Math.round(v * 100) / 100;

/** Add a title at the playhead (or at over.at). over: extra settings, `len` = length in seconds. */
function addTitle(tplId, over = {}) {
  if (!currentFile) { toast("Choose a video first."); return null; }
  const tp = getTitleTemplate(tplId), d = video.duration || 10;
  const { len, at, ...rest } = over;
  let start = Math.min(at ?? (video.currentTime || 0), Math.max(0, d - 0.6));
  const end = Math.min(d, start + (len ?? tp.dur));
  if (end - start < 0.5) start = Math.max(0, end - 0.5);
  const t = store.addTitle({ tpl: tplId, start: r2(start), end: r2(end), ...rest });
  selectTitle(t.id);
  video.currentTime = t.start + Math.min(1.0, (t.end - t.start) / 2);       // show it, a moment after it appears
  return t;
}
function selectTitle(id, { tab = true } = {}) {
  selectedTitleId = id;
  tl.setSelectedTitle(id);
  if (tab && id != null) openTab("paneTitles");
  buildTitleUI();
  drawPreview(true);
}
function onTitlesChanged(full) {
  tl.refreshTitles();
  if (selectedTitleId != null && !selectedTitle()) { selectedTitleId = null; tl.setSelectedTitle(null); full = true; }
  if (full) buildTitleUI(); else syncEditorTimes();
  updateDownloads();
  if (store.getTitles().some((x) => x.behind && !isPageTitle(x))) ensureSubject();
  drawPreview(true);
}
function syncEditorTimes() {
  const t = selectedTitle();
  if (!t) return;
  for (const [id, v] of [["teStart", t.start], ["teEnd", t.end]]) { const el = $(id); if (el && document.activeElement !== el) el.value = v.toFixed(2); }
}

function el(tag, cls, text) { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }

function buildTitleUI() {
  const list = store.getTitles();
  $("titleCount").textContent = list.length || "";
  $("titleListBox").hidden = !list.length;
  const box = $("titleList");
  box.innerHTML = "";
  list.forEach((t) => {
    const row = el("div", "trow" + (t.id === selectedTitleId ? " on" : ""));
    const name = el("span", "tname", titleName(t)), time = el("span", "ttime", `${fmtT(t.start)} – ${fmtT(t.end)}`);
    const del = el("button", "iconbtn", "×"); del.title = "Delete this title";
    del.onclick = (e) => { e.stopPropagation(); store.removeTitle(t.id); };
    row.append(name, time, del);
    row.onclick = () => { selectTitle(t.id); video.currentTime = t.start + Math.min(1.0, (t.end - t.start) / 2); };
    box.append(row);
  });
  buildTitleEditor();
}

function buildTitleEditor() {
  const t = selectedTitle(), ed = $("titleEditor");
  ed.hidden = !t;
  ed.innerHTML = "";
  if (!t) return;
  const tp = getTitleTemplate(t.tpl);

  const head = el("div", "thead"), nm = el("strong", null, tp.name), done = el("button", "linkbtn", "Done");
  done.onclick = () => selectTitle(null, { tab: false });
  head.append(nm, done); ed.append(head);

  // the texts
  for (const [key, label, multi] of tp.fields) {
    const lab = el("label", "f", label), inp = document.createElement(multi ? "textarea" : "input");
    if (!multi) inp.type = "text";
    inp.value = t.f?.[key] ?? tp.f[key] ?? "";
    inp.addEventListener("input", () => store.updateTitle(t.id, { f: { [key]: inp.value } }, "f:" + key, true));
    lab.append(inp); ed.append(lab);
  }

  // how it shows: on top of the video, or as a full page with its own background
  const pg = isPageTitle(t);
  ed.append(el("div", "srow2", "Show as"));
  const modeSeg = el("div", "seg2");
  for (const [val, label] of [[false, "On the video"], [true, "Full page"]]) {
    const b = el("button", pg === val ? "on" : "", label);
    b.onclick = () => store.updateTitle(t.id, { page: val }, "page");
    modeSeg.append(b);
  }
  ed.append(modeSeg);
  if (pg) {
    const bgl = el("label", "f", "Page background"), bgs = document.createElement("select");
    for (const [k, n] of PAGE_BACKGROUNDS) { const o = el("option", null, n); o.value = k; bgs.append(o); }
    bgs.value = t.bg || "doodle";
    bgs.onchange = () => store.updateTitle(t.id, { bg: bgs.value }, "bg");
    bgl.append(bgs); ed.append(bgl);
    if ((t.bg || "doodle") === "solid") {
      const cl = el("label", "f", "Background color"), ci2 = document.createElement("input"); ci2.type = "color"; ci2.value = t.bgColor || "#14161c";
      ci2.addEventListener("input", () => store.updateTitle(t.id, { bgColor: ci2.value }, "bgcolor", true));
      cl.append(ci2); ed.append(cl);
    }
    const tl2 = el("label", "f", "Page transition"), ts = document.createElement("select");
    for (const [k, n] of PAGE_ANIMS) { const o = el("option", null, n); o.value = k; ts.append(o); }
    ts.value = t.pageAnim || "fade";
    ts.onchange = () => store.updateTitle(t.id, { pageAnim: ts.value }, "pageanim");
    tl2.append(ts); ed.append(tl2);
  }

  // when it is on screen
  const two = el("div", "two");
  const mk = (id, label, val, apply) => {
    const lab = el("label", "f", label), i = document.createElement("input");
    i.type = "number"; i.step = "0.1"; i.min = "0"; i.id = id; i.value = val.toFixed(2);
    i.addEventListener("change", () => apply(parseFloat(i.value)));
    lab.append(i); return lab;
  };
  const d = video.duration || 9999;
  two.append(
    mk("teStart", "On screen from (s)", t.start, (v) => { if (Number.isFinite(v)) store.updateTitle(t.id, { start: r2(Math.min(Math.max(0, v), t.end - 0.3)) }, "start"); }),
    mk("teEnd", "until (s)", t.end, (v) => { if (Number.isFinite(v)) store.updateTitle(t.id, { end: r2(Math.min(d, Math.max(v, t.start + 0.3))) }, "end"); }),
  );
  ed.append(two);

  // size and angle
  const slider = (label, min, max, val, unit, apply, key) => {
    const row = el("div", "srow2"), v = el("span", null, val + unit); row.append(el("span", null, label), v);
    const i = document.createElement("input"); i.type = "range"; i.min = min; i.max = max; i.step = 1; i.value = val;
    const paint = () => i.style.setProperty("--p", `${((i.value - i.min) / (i.max - i.min)) * 100}%`); paint();
    i.addEventListener("input", () => { v.textContent = i.value + unit; paint(); apply(Number(i.value)); });
    ed.append(row, i);
  };
  slider("Size", 30, 250, Math.round((t.scale ?? 1) * 100), "%", (v) => store.updateTitle(t.id, { scale: v / 100 }, "scale", true));
  slider("Angle", -45, 45, Math.round(t.rot || 0), "°", (v) => store.updateTitle(t.id, { rot: v }, "rot", true));

  // animation, font
  const anim = el("label", "f", "Animation"), sel = document.createElement("select");
  for (const [k, n] of TITLE_ANIMS) { const o = el("option", null, n); o.value = k; sel.append(o); }
  sel.value = t.anim || tp.anim;
  sel.onchange = () => store.updateTitle(t.id, { anim: sel.value }, "anim");
  anim.append(sel); ed.append(anim);
  if (tp.fontable) {
    const fl = el("label", "f", "Font"), fs = document.createElement("select");
    for (const [k, n] of Object.entries(TITLE_FONTS)) { const o = el("option", null, n); o.value = k; fs.append(o); }
    fs.value = t.font || (t.tpl === "quote" ? "playfair" : "anton");
    fs.onchange = () => store.updateTitle(t.id, { font: fs.value }, "font");
    fl.append(fs); ed.append(fl);
  }

  // colour
  ed.append(el("div", "srow2", "Color"));
  const sw = el("div", "swatches"); sw.style.marginBottom = "8px";
  const cur = t.accent || tp.accent;
  for (const c of ACCENTS) {
    const b = el("button", "sw" + (cur.toLowerCase() === c ? " on" : "")); b.style.background = c; b.title = c;
    b.onclick = () => store.updateTitle(t.id, { accent: c }, "accent");
    sw.append(b);
  }
  const cust = el("label", "sw custom"), ci = document.createElement("input"); ci.type = "color"; ci.value = /^#[0-9a-f]{6}$/i.test(cur) ? cur : "#ffffff";
  ci.addEventListener("input", () => store.updateTitle(t.id, { accent: ci.value }, "accent", true));
  cust.append(ci, el("span")); cust.querySelector("span").dataset.icon = "plus"; cust.querySelector("span").dataset.size = "16";
  sw.append(cust); ed.append(sw); paintIcons(sw);

  // behind the person (only for titles on the video)
  if (!pg) {
    const tg = el("label", "toggle2"), cb = document.createElement("input"); cb.type = "checkbox"; cb.checked = !!t.behind;
    const lbl = el("span", null, "Behind the person");
    cb.onchange = () => { store.updateTitle(t.id, { behind: cb.checked }, "behind"); if (cb.checked) ensureSubject(); };
    tg.append(cb, lbl); ed.append(tg);
  }
  if (!pg && t.behind) { const st = el("div", "fhint", { idle: "Subject detection: not loaded yet", loading: "Subject detection: loading…", ready: "Subject detection: ready", error: "Subject detection could not load (needs internet)" }[subjectState()]); ed.append(st); }

  const foot = el("div", "tfoot");
  const reset = el("button", "btn ghost", "Reset position"); reset.onclick = () => store.updateTitle(t.id, { x: null, y: null }, "pos");
  const dup = el("button", "btn ghost", "Duplicate"); dup.onclick = () => { const c = store.duplicateTitle(t.id); if (c) selectTitle(c.id); };
  const del = el("button", "btn danger", "Delete"); del.onclick = () => store.removeTitle(t.id);
  foot.append(reset, dup, del); ed.append(foot);
  ed.append(el("div", "fhint", "Tip: drag the title on the video to move it. Drag its bar on the timeline to change when it appears."));
}
onSubjectState(() => { if (selectedTitle()?.behind) buildTitleEditor(); });

// ---- the gallery of titles ----
let titleCat = "All", titleQuery = "", titleHover = null;
let addMode = (() => { try { return localStorage.getItem("rus:addmode") || "auto"; } catch { return "auto"; } })();     // auto | page | video
const addModeOver = () => (addMode === "page" ? { page: true } : addMode === "video" ? { page: false } : {});
function buildAddMode() {
  const box = $("addMode");
  box.innerHTML = "";
  for (const [v, label] of [["auto", "Suggested"], ["page", "Full page"], ["video", "On the video"]]) {
    const b = el("button", addMode === v ? "on" : "", label);
    b.onclick = () => { addMode = v; try { localStorage.setItem("rus:addmode", v); } catch { /* ignore */ } buildAddMode(); };
    box.append(b);
  }
}
function drawTitleCard(canvas, tp, local) {
  const x = canvas.getContext("2d"), w = canvas.width, h = canvas.height;
  const g = x.createLinearGradient(0, 0, w, h);
  g.addColorStop(0, "#2a3140"); g.addColorStop(0.55, "#1a202b"); g.addColorStop(1, "#0f131a");
  x.fillStyle = g; x.fillRect(0, 0, w, h);
  const r = x.createRadialGradient(w * 0.5, h * 0.4, 4, w * 0.5, h * 0.4, h);
  r.addColorStop(0, "rgba(255,255,255,0.1)"); r.addColorStop(1, "rgba(255,255,255,0)"); x.fillStyle = r; x.fillRect(0, 0, w, h);
  drawTitleThumb(x, w, h, tp, local, null, style.urduFont);
}
function buildTitleGallery() {
  clearInterval(titleHover);
  const fb = $("titleFilter");
  fb.innerHTML = "";
  for (const cat of ["All", ...TITLE_CATEGORIES]) {
    const n = cat === "All" ? TITLE_TEMPLATES.length : TITLE_TEMPLATES.filter((t) => t.cat === cat).length;
    const b = el("button", "chip" + (titleCat === cat ? " on" : ""), `${cat} ${n}`);
    b.onclick = () => { titleCat = cat; buildTitleGallery(); };
    fb.append(b);
  }
  const box = $("titleGallery");
  box.innerHTML = "";
  const q = titleQuery.trim().toLowerCase();
  for (const cat of TITLE_CATEGORIES) {
    if (titleCat !== "All" && titleCat !== cat) continue;
    const items = TITLE_TEMPLATES.filter((t) => t.cat === cat && (!q || t.name.toLowerCase().includes(q) || cat.toLowerCase().includes(q)));
    if (!items.length) continue;
    const grid = el("div", "tpls");
    for (const tp of items) {
      const b = el("button", "tpl"); b.title = `Add “${tp.name}” at the playhead`;
      const c = document.createElement("canvas"); c.width = 320; c.height = 180;
      drawTitleCard(c, tp, Math.min(1.6, tp.dur * 0.55));
      b.append(c, el("span", "tname", tp.name));
      b.addEventListener("mouseenter", () => {
        clearInterval(titleHover);
        const t0 = performance.now();
        titleHover = setInterval(() => drawTitleCard(c, tp, (((performance.now() - t0) / 1000) % (tp.dur + 0.6))), 33);
      });
      b.addEventListener("mouseleave", () => { clearInterval(titleHover); drawTitleCard(c, tp, Math.min(1.6, tp.dur * 0.55)); });
      b.onclick = () => { clearInterval(titleHover); addTitle(tp.id, addModeOver()); };
      grid.append(b);
    }
    box.append(el("div", "tplcat", cat), grid);
  }
  if (!box.children.length) box.append(el("div", "fhint", "No titles match your search."));
}
$("titleSearch").addEventListener("input", () => { titleQuery = $("titleSearch").value; buildTitleGallery(); });
$("addText").addEventListener("click", () => {
  const t = addTitle("plain");
  if (t) setTimeout(() => document.querySelector("#titleEditor textarea")?.select(), 50);
});

// ---- find numbers in the talk ----
$("findNums").addEventListener("click", () => {
  const lines = store.getLines(), box = $("suggest");
  if (!lines.length) { toast("Generate subtitles first. Then I can find the numbers in them."); return; }
  const found = [];
  for (const l of lines) { const n = findNumbers(`${l.roman} ${l.urdu}`); if (n.length) found.push({ l, value: n[0] }); }
  box.innerHTML = "";
  if (!found.length) { box.hidden = true; toast("No numbers found in your subtitles."); return; }
  box.hidden = false;
  for (const { l, value } of found.slice(0, 8)) {
    const row = el("div", "sugg"), v = el("b", null, value), sp = el("span", null, textOf(l) || l.urdu);
    const add = el("button", "btn ghost sm", "Add");
    add.onclick = () => addTitle("figure", { at: l.start, len: Math.max(2.5, l.end - l.start + 0.6), f: { value, label: (textOf(l) || "").slice(0, 44) } });
    row.append(v, sp, add); box.append(row);
  }
});

// ---- drag a title on the video ----
let tdrag = null;
$("stageBox").addEventListener("pointerdown", (e) => {
  const t = selectedTitle();
  if (!t || !titlesTabActive() || !overlay.width) return;
  const now = video.currentTime;
  if (now < t.start || now >= t.end) return;
  const r = $("stageBox").getBoundingClientRect();
  const px = ((e.clientX - r.left) / r.width) * overlay.width, py = ((e.clientY - r.top) / r.height) * overlay.height;
  if (!hitTitle(overlay.width, overlay.height, t, px, py)) return;
  const tp = getTitleTemplate(t.tpl);
  tdrag = { id: t.id, px, py, x0: t.x ?? tp.at.x, y0: t.y ?? tp.at.y, moved: false };
  $("stageBox").setPointerCapture(e.pointerId);
  e.preventDefault(); e.stopPropagation();
}, true);
$("stageBox").addEventListener("pointermove", (e) => {
  if (!tdrag) return;
  const r = $("stageBox").getBoundingClientRect();
  const px = ((e.clientX - r.left) / r.width) * overlay.width, py = ((e.clientY - r.top) / r.height) * overlay.height;
  const dx = (px - tdrag.px) / overlay.width, dy = (py - tdrag.py) / overlay.height;
  if (Math.abs(dx) + Math.abs(dy) > 0.003) tdrag.moved = true;
  if (tdrag.moved) store.updateTitle(tdrag.id, { x: Math.round((tdrag.x0 + dx) * 1000) / 1000, y: Math.round((tdrag.y0 + dy) * 1000) / 1000 }, "pos-drag", true);
});
const endTitleDrag = () => { if (tdrag) { if (tdrag.moved) suppressClick = true; tdrag = null; } };
$("stageBox").addEventListener("pointerup", endTitleDrag);
$("stageBox").addEventListener("pointercancel", endTitleDrag);

buildAddMode(); buildTitleGallery(); buildTitleUI();
ensureDisplayFonts().then(() => buildTitleGallery());

// ---------- subtitle language switch ----------
function paintLang() {
  const ur = lang() === "urdu";
  document.querySelectorAll(".langseg button").forEach((b) => b.classList.toggle("on", b.dataset.lang === lang()));
  $("namesField").classList.toggle("dim", ur);
  $("names").disabled = ur;
  $("namesHint").textContent = ur ? "Only used for Roman Urdu." : "They are spelled exactly as you type them.";
  document.querySelector('.step[data-step="write"]').hidden = ur;
}
function setLang(v) {
  if (v === lang()) return;
  store.setMeta({ lang: v }); store.rememberLang(v); markSaving();
  paintLang(); buildFonts(); buildTemplates(); buildList(); drawPreview(true);
  if (v === "urdu") ensureUrduFonts().then(() => { buildTemplates(); drawPreview(true); });
  if (v === "roman" && store.getLines().some((l) => !l.roman.trim())) toast("Press “Write missing lines” to create the Roman Urdu.");
}
document.querySelectorAll(".langseg button").forEach((b) => b.addEventListener("click", () => { if (!busy()) setLang(b.dataset.lang); }));
ensureUrduFonts().then(() => { buildTemplates(); drawPreview(true); });    // load the Urdu fonts in the background

paintLang(); buildFonts();
buildList();
renderSide();
