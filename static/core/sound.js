/* Toene – alle Signale stehen in config.js unter SOUND.cues.
   play("turn") spielt ein Signal, toggle() schaltet den Ton um.
   SOUND.volume (Einstellungsfenster) regelt alle Signale gemeinsam. */
import { SOUND } from "../config.js";

let ac = null;
let on = localStorage.getItem("sound") !== "0";

export const soundOn = () => on;

export function toggleSound() {
  on = !on;
  localStorage.setItem("sound", on ? "1" : "0");
  if (on) play("hit");
  return on;
}

function ctx() {
  ac = ac || new (window.AudioContext || window.webkitAudioContext)();
  if (ac.state === "suspended") ac.resume();
  return ac;
}

/* Ein Signal aus SOUND.cues abspielen. */
export function play(cue) {
  const notes = SOUND.cues[cue];
  const master = SOUND.volume ?? 1;
  if (!on || !notes || master <= 0) return;
  try {
    const a = ctx(), t0 = a.currentTime;
    notes.forEach(([freq, at, dur, type = "sine", vol = 0.2, glide, vib]) => {
      const t = t0 + at;
      const osc = a.createOscillator(), gain = a.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, t);
      if (glide) osc.frequency.exponentialRampToValueAtTime(glide, t + dur);
      if (vib) {                                   // letzter Ton eiert (Tuba)
        const lfo = a.createOscillator(), amp = a.createGain();
        lfo.frequency.value = 6; amp.gain.value = 4;
        lfo.connect(amp).connect(osc.frequency);
        lfo.start(t); lfo.stop(t + dur);
      }
      gain.gain.setValueAtTime(0.0001, t);
      gain.gain.exponentialRampToValueAtTime(Math.max(0.0002, vol * master), t + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      osc.connect(gain).connect(a.destination);
      osc.start(t); osc.stop(t + dur + 0.02);
    });
  } catch (e) { /* Audio nicht verfuegbar – egal */ }
}
