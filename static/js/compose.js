// Everything drawn over the video, in the right order. Used by the preview AND the MP4 export.
//   full-page titles (a background that hides the video) -> titles marked "behind subject" -> the person cut-out
//   -> normal titles -> captions
// (a "behind subject" caption template brings its own person cut-out, so titles go on top of it;
//  while a full page is showing there is no picture to cut a person out of, so captions use their small front style)
import { drawCaption, isBehind, getTemplate } from "./captions.js";
import { drawTitle, drawPage, isPageTitle } from "./titles.js";

/**
 * @param line   prepared subtitle line (from prepareLine) or null
 * @param titles all titles of the video
 * @param fgFor  function returning the person cut-out painter (or undefined). Only called when it is needed.
 * @param frame  the video picture (for a blurred page background). Defaults to the canvas itself.
 */
export function drawOverlays(ctx, W, H, t, { line, style, titles = [], fgFor, frame }) {
  const active = titles.filter((x) => t >= x.start && t < x.end);
  if (!line && !active.length) return;
  const opts = { urduFont: style.urduFont };
  const pages = active.filter(isPageTitle), others = active.filter((x) => !isPageTitle(x));
  const pageOn = pages.length > 0;

  for (const x of pages) { drawPage(ctx, W, H, x, t, frame || ctx.canvas); drawTitle(ctx, W, H, x, t, opts); }

  const behindT = pageOn ? [] : others.filter((x) => x.behind), frontT = pageOn ? others : others.filter((x) => !x.behind);
  let capStyle = style, capBehind = !!line && isBehind(style.template);
  if (capBehind && pageOn) {                                       // no person cut-out on a page: use the template's small front caption
    const tp = getTemplate(style.template);
    capStyle = { ...style, template: tp.front, size: (style.size ?? 5.5) * tp.frontScale, color: "auto" }; capBehind = false;
  }
  const fg = behindT.length || capBehind ? (fgFor && fgFor()) || null : null;

  for (const x of behindT) drawTitle(ctx, W, H, x, t, { ...opts, alphaMul: fg ? 1 : 0.55 });     // faint until the person mask is ready
  if (!capBehind) {
    if (behindT.length && fg) fg(ctx);
    for (const x of frontT) drawTitle(ctx, W, H, x, t, opts);
    if (line) drawCaption(ctx, W, H, line, t, capStyle);
  } else {
    drawCaption(ctx, W, H, line, t, capStyle, fg || undefined);
    for (const x of frontT) drawTitle(ctx, W, H, x, t, opts);
  }
}
