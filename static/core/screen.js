/* Full screen, from the button in the bar.

   On a tablet or a TV next to the board the browser's own bars take a good
   part of the screen. One tap hides them; Esc or the same button brings them
   back. Browsers without the Fullscreen API on elements (Safari on the
   iPhone) do not get the button at all - "Add to Home Screen" gives them a
   window without bars instead (manifest.webmanifest). */
import { $ } from "./dom.js";
import { barIcon } from "./icons.js";

const root = () => document.documentElement;

export const supported = () => typeof document !== "undefined"
  && !!(root().requestFullscreen || root().webkitRequestFullscreen);

export const isFull = () => !!(document.fullscreenElement || document.webkitFullscreenElement);

export function toggle() {
  if (isFull()) {
    (document.exitFullscreen || document.webkitExitFullscreen).call(document);
  } else {
    const r = root();
    const p = (r.requestFullscreen || r.webkitRequestFullscreen).call(r, { navigationUI: "hide" });
    if (p && p.catch) p.catch(() => {});      // refused (iframe, policy): nothing to do
  }
}

function render() {
  const b = $("fullBtn");
  if (!b) return;
  const full = isFull();
  b.innerHTML = barIcon(full ? "fullscreenExit" : "fullscreen");
  b.title = full ? "Leave full screen" : "Full screen";
  b.setAttribute("aria-label", b.title);
  b.setAttribute("aria-pressed", String(full));
}

export function initScreen() {
  const b = $("fullBtn");
  if (!b) return;
  if (!supported()) { b.remove(); return; }
  b.hidden = false;
  b.onclick = toggle;
  document.addEventListener("fullscreenchange", render);
  document.addEventListener("webkitfullscreenchange", render);
  render();
}
