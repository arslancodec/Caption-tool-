// Zoomable timeline: ruler, subtitle blocks, audio waveform and playhead.
const STEPS = [0.5, 1, 2, 5, 10, 15, 30, 60, 120, 300, 600, 1800];
const fmt = (t, step = 1) => {
  if (step >= 1) return `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, "0")}`;
  const s = Math.round(t * 10) / 10;                                  // half-second ticks need a decimal
  return `${Math.floor(s / 60)}:${(s % 60).toFixed(1).padStart(4, "0")}`;
};

export function createTimeline(o) {
  // o: { scroll, content, ruler, titlesEl, track, wave, playhead, zoom, getLines, getText, getWords, getTitles, getTitleName, getDuration,
  //      onSeek, onBlock, onWordMove, onWordEnd, onTitleSelect, onTitleDrag }
  let pps = 90;                 // pixels per second
  let peaks = null, binSec = 0.01;
  let activeId = null, activeRange = null;
  let scrubbing = false, raf = 0;
  let mode = "lines";                // "lines" or "words" (words can be dragged to fix their timing)
  let wordEls = [], lastWordOn = -1, drag = null;
  let tdrag = null, selTitle = null;     // dragging / selected title bar

  const vw = () => Math.max(200, o.scroll.clientWidth);
  const dur = () => o.getDuration() || 0;
  const bounds = () => { const a = Math.max(1.5, vw() / Math.max(dur(), 1)); return [a, Math.max(a * 1.5, 320)]; };
  const fromSlider = (v) => { const [a, b] = bounds(); return a * Math.pow(b / a, v / 100); };
  const toSlider = (p) => { const [a, b] = bounds(); return (100 * Math.log(p / a)) / Math.log(b / a); };

  function render() {
    const d = dur();
    if (!d) return;
    o.content.style.width = Math.max(vw(), d * pps) + "px";
    // ruler
    const step = STEPS.find((s) => s * pps >= 72) || 1800;
    o.ruler.innerHTML = "";
    for (let t = 0; t <= d + 0.001; t += step) {
      const s = document.createElement("span");
      s.style.left = t * pps + "px"; s.textContent = fmt(t, step);
      o.ruler.append(s);
    }
    // blocks
    o.track.querySelectorAll(".tl-block,.tl-word").forEach((b) => b.remove());
    wordEls = []; lastWordOn = -1;
    if (mode === "words") for (const l of o.getLines()) addWordBlocks(l);
    else for (const l of o.getLines()) {
      const b = document.createElement("div");
      const txt = o.getText(l);
      b.className = "tl-block" + (txt.trim() ? "" : " missing") + (l.id === activeId ? " active" : "");
      b.dir = "auto";
      b.dataset.id = l.id;
      b.style.left = l.start * pps + "px";
      b.style.width = Math.max(4, (l.end - l.start) * pps - 3) + "px";
      b.textContent = txt || "…"; b.title = txt || "(not written yet)";
      o.track.append(b);
    }
    renderTitles();
    sizeWave(); drawWave();
  }

  /** The titles row: one bar per title. Drag the middle to move it, drag an end to resize it. */
  function renderTitles() {
    if (!o.titlesEl) return;
    const list = o.getTitles ? o.getTitles() : [];
    o.titlesEl.innerHTML = "";
    o.titlesEl.classList.toggle("has", list.length > 0);
    for (const t of list) {
      const b = document.createElement("div");
      b.className = "tl-title" + (o.isPageTitle && o.isPageTitle(t) ? " page" : "") + (t.id === selTitle ? " sel" : "");
      b.dataset.id = t.id;
      b.style.left = t.start * pps + "px";
      b.style.width = Math.max(16, (t.end - t.start) * pps - 2) + "px";
      const l = document.createElement("i"); l.className = "th l";
      const s = document.createElement("span"); s.textContent = o.getTitleName(t);
      const r = document.createElement("i"); r.className = "th r";
      b.append(l, s, r); b.title = o.getTitleName(t);
      o.titlesEl.append(b);
    }
  }

  /** One block per word of a line. The left edge of every word except the first can be dragged. */
  function addWordBlocks(l) {
    const words = o.getWords(l);
    words.forEach((w, i) => {
      const b = document.createElement("div");
      b.className = "tl-word" + (l.id === activeId ? " sel" : "");
      b.dataset.line = l.id; b.dataset.idx = i; b.dir = "auto";
      b.style.left = w.s * pps + "px";
      b.style.width = Math.max(3, (w.e - w.s) * pps - 2) + "px";
      b.title = w.t;
      const label = document.createElement("span"); label.textContent = w.t; b.append(label);
      if (i > 0) { const h = document.createElement("i"); h.className = "tl-handle"; h.title = "Drag to change when this word starts"; b.append(h); }
      o.track.append(b);
      wordEls.push({ el: b, s: w.s, e: w.e });
    });
  }
  function removeLineWords(id) { o.track.querySelectorAll(`.tl-word[data-line="${id}"]`).forEach((b) => b.remove()); wordEls = wordEls.filter((x) => x.el.isConnected); lastWordOn = -1; }

  function sizeWave() {
    const dpr = window.devicePixelRatio || 1, w = vw(), h = 64;
    o.wave.width = Math.round(w * dpr); o.wave.height = Math.round(h * dpr);
    o.wave.style.width = w + "px"; o.wave.style.height = h + "px";
  }

  function drawWave() {
    const c = o.wave, ctx = c.getContext("2d"), dpr = window.devicePixelRatio || 1;
    ctx.clearRect(0, 0, c.width, c.height);
    if (!peaks) return;
    const w = c.width / dpr, h = c.height / dpr, left = o.scroll.scrollLeft;
    ctx.save(); ctx.scale(dpr, dpr);
    const bar = 2.6, gap = 4;
    for (let x = 0; x < w; x += gap) {
      const t0 = (left + x) / pps, t1 = (left + x + gap) / pps;
      let i0 = Math.floor(t0 / binSec), i1 = Math.max(i0, Math.floor(t1 / binSec));
      if (i0 >= peaks.length) break;
      let m = 0;
      for (let i = i0; i <= i1 && i < peaks.length; i++) if (peaks[i] > m) m = peaks[i];
      const bh = Math.max(2, m * (h - 8));
      const tm = (t0 + t1) / 2;
      const hot = activeRange && tm >= activeRange[0] && tm <= activeRange[1];
      ctx.fillStyle = hot ? "rgba(66,211,200,.85)" : "rgba(255,255,255,.30)";
      ctx.beginPath(); ctx.roundRect(x, (h - bh) / 2, bar, bh, 1.3); ctx.fill();
    }
    ctx.restore();
  }
  const scheduleWave = () => { cancelAnimationFrame(raf); raf = requestAnimationFrame(drawWave); };

  function setPps(p, keepTime) {
    const [a, b] = bounds();
    const center = keepTime ?? (o.scroll.scrollLeft + vw() / 2) / pps;
    pps = Math.min(b, Math.max(a, p));
    o.zoom.value = toSlider(pps); o.zoom.style.setProperty("--p", o.zoom.value + "%");
    render();
    o.scroll.scrollLeft = center * pps - vw() / 2;
    scheduleWave();
  }

  // ----- public -----
  const api = {
    build() {                                 // after the lines or the video changed
      render();
    },
    reset() {                                 // new video loaded
      peaks = null; activeId = null; activeRange = null;
      const [a] = bounds();
      pps = Math.max(a, Math.min(90, bounds()[1]));
      o.zoom.value = toSlider(pps); o.zoom.style.setProperty("--p", o.zoom.value + "%");
      o.scroll.scrollLeft = 0;
      render();
    },
    setPeaks(p) { peaks = p ? p.peaks : null; binSec = p ? p.binSec : 0.01; scheduleWave(); },
    setActive(id) {
      if (id === activeId) return;
      activeId = id;
      const l = o.getLines().find((x) => x.id === id);
      activeRange = l ? [l.start, l.end] : null;
      o.track.querySelectorAll(".tl-block.active").forEach((b) => b.classList.remove("active"));
      if (id != null) o.track.querySelector(`.tl-block[data-id="${id}"]`)?.classList.add("active");
      o.track.querySelectorAll(".tl-word.sel").forEach((b) => b.classList.remove("sel"));
      if (id != null) o.track.querySelectorAll(`.tl-word[data-line="${id}"]`).forEach((b) => b.classList.add("sel"));
      scheduleWave();
    },
    refreshTitles() { renderTitles(); },
    setSelectedTitle(id) {
      selTitle = id;
      o.titlesEl?.querySelectorAll(".tl-title").forEach((b) => b.classList.toggle("sel", Number(b.dataset.id) === id));
    },
    setMode(m) { mode = m === "words" ? "words" : "lines"; render(); },
    getMode: () => mode,
    refreshLine(id) {                         // one line's words changed (a drag): rebuild just those blocks
      if (mode !== "words") return;
      const l = o.getLines().find((x) => x.id === id);
      removeLineWords(id);
      if (l) addWordBlocks(l);
    },
    updateBlock(id, text) {
      if (mode === "words") return;
      const b = o.track.querySelector(`.tl-block[data-id="${id}"]`);
      if (b) { b.textContent = text || "…"; b.title = text || "(not written yet)"; b.classList.toggle("missing", !text.trim()); }
    },
    update(t, playing) {                      // every frame
      o.playhead.style.left = t * pps + "px";
      if (mode === "words" && wordEls.length) {          // mark the word being spoken
        const i = wordEls.findIndex((x) => t >= x.s && t < x.e);
        if (i !== lastWordOn) { wordEls[lastWordOn]?.el.classList.remove("on"); wordEls[i]?.el.classList.add("on"); lastWordOn = i; }
      }
      if (playing && !scrubbing) {
        const x = t * pps, left = o.scroll.scrollLeft, w = vw();
        if (x > left + w - 60 || x < left) o.scroll.scrollLeft = Math.max(0, x - w * 0.25);
      }
    },
    revealTime(t) {                           // scroll so time t is visible
      const x = t * pps, left = o.scroll.scrollLeft, w = vw();
      if (x < left + 40 || x > left + w - 40) o.scroll.scrollLeft = Math.max(0, x - w / 2);
    },
  };

  // ----- events -----
  o.scroll.addEventListener("scroll", scheduleWave, { passive: true });
  new ResizeObserver(() => { if (dur()) { render(); } }).observe(o.scroll);
  o.zoom.addEventListener("input", () => setPps(fromSlider(Number(o.zoom.value))));
  o.scroll.addEventListener("wheel", (e) => {
    if (!(e.ctrlKey || e.metaKey)) return;     // Ctrl + wheel zooms; plain wheel scrolls sideways
    e.preventDefault();
    const r = o.content.getBoundingClientRect();
    setPps(pps * (e.deltaY < 0 ? 1.2 : 1 / 1.2), (e.clientX - r.left) / pps);
  }, { passive: false });

  const seekAt = (e) => {
    const r = o.content.getBoundingClientRect();
    o.onSeek(Math.min(dur(), Math.max(0, (e.clientX - r.left) / pps)));
  };
  const timeAt = (e) => (e.clientX - o.content.getBoundingClientRect().left) / pps;
  o.content.addEventListener("pointerdown", (e) => {
    const tb = e.target.closest(".tl-title");
    if (tb) {                                               // a title bar: select it, then move or resize on drag
      const id = Number(tb.dataset.id), t = o.getTitles().find((x) => x.id === id);
      if (t) {
        const mode = e.target.classList.contains("l") ? "l" : e.target.classList.contains("r") ? "r" : "move";
        tdrag = { id, mode, x0: e.clientX, s0: t.start, e0: t.end, moved: false };
        o.content.setPointerCapture(e.pointerId); e.preventDefault(); o.onTitleSelect(id);
      }
      return;
    }
    const handle = e.target.closest(".tl-handle");
    if (handle) {                                           // start dragging the start of a word
      const w = handle.parentElement;
      drag = { line: Number(w.dataset.line), idx: Number(w.dataset.idx) };
      o.content.setPointerCapture(e.pointerId); e.preventDefault(); return;
    }
    const word = e.target.closest(".tl-word");
    if (word) { o.onBlock(Number(word.dataset.line)); return; }
    const blk = e.target.closest(".tl-block");
    if (blk) { o.onBlock(Number(blk.dataset.id)); return; }
    scrubbing = true; o.content.setPointerCapture(e.pointerId); seekAt(e);
  });
  o.content.addEventListener("pointermove", (e) => {
    if (tdrag) {
      const dt = (e.clientX - tdrag.x0) / pps, d = dur(), len = tdrag.e0 - tdrag.s0;
      let s = tdrag.s0, en = tdrag.e0;
      if (tdrag.mode === "move") { s = Math.min(Math.max(0, tdrag.s0 + dt), Math.max(0, d - len)); en = s + len; }
      else if (tdrag.mode === "l") s = Math.min(Math.max(0, tdrag.s0 + dt), tdrag.e0 - 0.3);
      else en = Math.max(Math.min(d, tdrag.e0 + dt), tdrag.s0 + 0.3);
      if (Math.abs(e.clientX - tdrag.x0) > 2) tdrag.moved = true;
      if (tdrag.moved) o.onTitleDrag(tdrag.id, Math.round(s * 100) / 100, Math.round(en * 100) / 100);
    }
    else if (drag) { o.onWordMove(drag.line, drag.idx, timeAt(e)); api.refreshLine(drag.line); }
    else if (scrubbing) seekAt(e);
  });
  const endDrag = () => { scrubbing = false; tdrag = null; if (drag) { const d = drag; drag = null; o.onWordEnd(d.line); } };
  o.content.addEventListener("pointerup", endDrag);
  o.content.addEventListener("pointercancel", endDrag);

  return api;
}
