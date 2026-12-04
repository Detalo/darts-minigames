/* Keep the screen on while a game is open.

   A tablet next to the board goes dark after a minute or two - in the middle
   of a leg, while everyone is looking at the oche and nobody touches it.

   Two ways, the better one first:

   - The Screen Wake Lock API. Only in a secure context: https, or the page
     opened as localhost. The browser drops the lock by itself whenever the
     tab is hidden, so it is taken again when the tab comes back.
   - Everywhere else a tiny silent video on a loop. Mobile browsers keep the
     screen on while a video plays. This is what covers the usual home setup:
     a tablet opening http://<computer>:8080, which is not a secure context.

   want(true/false) says whether a game is open; UI.wakeLock (settings window)
   can switch the whole thing off. refresh() re-reads that setting. */
import { UI } from "../config.js";

let wanted = false;
let lock = null;        // WakeLockSentinel while we hold one
let asking = false;     // a request is under way - do not send a second one
let video = null;

const enabled = () => wanted && UI.wakeLock !== false;
const apiUsable = () => typeof navigator !== "undefined" && "wakeLock" in navigator
  && typeof isSecureContext !== "undefined" && isSecureContext;

export function want(on) {
  wanted = !!on;
  sync();
}

export const refresh = () => sync();

/* Is the screen being kept on right now? For the tests and the console. */
export const holding = () => !!lock || !!(video && !video.paused);

async function sync() {
  if (typeof document === "undefined") return;
  const on = enabled() && document.visibilityState === "visible";
  if (!on) { release(); return; }
  if (apiUsable()) {
    if (lock || asking) return;
    asking = true;
    try {
      lock = await navigator.wakeLock.request("screen");
      lock.addEventListener("release", () => { lock = null; });
      stopVideo();
      // The game may have closed while we waited for the lock.
      if (!enabled()) release();
    } catch (e) {
      // Refused (battery saver, policy): fall back to the video.
      startVideo();
    } finally {
      asking = false;
    }
    return;
  }
  startVideo();
}

function release() {
  if (lock) { lock.release().catch(() => {}); lock = null; }
  stopVideo();
}

function startVideo() {
  if (!video) {
    video = document.createElement("video");
    video.src = "keep-awake.mp4";
    video.muted = true;
    video.loop = true;
    video.playsInline = true;
    video.setAttribute("playsinline", "");
    video.setAttribute("aria-hidden", "true");
    // In the page but invisible: some browsers do not play a detached video.
    video.style.cssText = "position:fixed;width:1px;height:1px;opacity:0;pointer-events:none;left:0;top:0";
    document.body.appendChild(video);
  }
  if (video.paused) video.play().catch(() => {});      // blocked without a tap first - the next sync tries again
}

function stopVideo() {
  if (video && !video.paused) video.pause();
}

if (typeof document !== "undefined") {
  document.addEventListener("visibilitychange", sync);
  // A muted video may need a gesture first in some browsers: the first tap
  // in a game is enough.
  document.addEventListener("pointerdown", () => { if (enabled() && !holding()) sync(); }, { passive: true });
}
