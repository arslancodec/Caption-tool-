const pad = (n, w) => String(n).padStart(w, "0");
function stamp(t) {
  const ms = Math.round(t * 1000);
  return `${pad(Math.floor(ms / 3600000), 2)}:${pad(Math.floor(ms / 60000) % 60, 2)}:${pad(Math.floor(ms / 1000) % 60, 2)},${pad(ms % 1000, 3)}`;
}
/** lines: [{start,end,text}] */
export function toSrt(lines) {
  return lines.filter((l) => l.text.trim()).map((l, i) =>
    `${i + 1}\n${stamp(l.start)} --> ${stamp(l.end)}\n${l.text.trim()}\n`).join("\n");
}
export function downloadBlob(blob, name) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = name;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 120000);   // big files need time to start saving
}
