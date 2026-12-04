/* Settings window – one place for every knob in config.js.

   Each entry only names the path in the configuration ("UI.flashMs"), the kind
   of field and when the change takes effect. Need a new knob? Add it to
   GROUPS – the form, saving and resetting all come from here.

   effect:
     (empty)  applies at once, the display is redrawn
     "board"  the board is redrawn (the colours live in the drawn SVG)
     "game"   applies from the next game on (the running game stays as it is)

   Only what differs from the default is saved – see the bottom of config.js. */
import {
  PLAYERS, defaultSetting, getSetting, resetSettings,
  savedSettings, saveSettings, setSetting,
} from "../config.js";
import { $, esc } from "./dom.js";
import { play } from "./sound.js";
import { THEMES, applyAnim, applyTheme, themeOptions } from "./theme.js";
import { RING_LEVELS } from "./board.js";

/* Field shorthands. */
const num = (path, label, min, max, step, unit, effect) =>
  ({ path, label, type: "num", min, max, step, unit, effect });
const col = (path, label, effect) => ({ path, label, type: "color", effect });
const chk = (path, label, effect) => ({ path, label, type: "check", effect });
const sel = (path, label, options, effect) => ({ path, label, type: "select", options, effect });
const cue = (key, label) => ({ path: "SOUND.cues." + key, label, type: "cue", key });
/* A row that saves nothing but triggers something – the caller
   gets the click via hooks.onAction(key, button). */
const act = (key, label, button) => ({ key, label, button, type: "action" });

/* A note is [Hz, start s, duration s, waveform, volume, glide Hz, vibrato].
   The full form is always saved; play() treats 0 and false as "not there". */
const WAVES = ["sine", "triangle", "square", "sawtooth"];
const COLS = [
  { i: 0, head: "Hz", min: 20, max: 4000, step: 1 },
  { i: 1, head: "at s", min: 0, max: 5, step: 0.01 },
  { i: 2, head: "length s", min: 0.02, max: 5, step: 0.01 },
  { i: 3, head: "Wave", wave: true },
  { i: 4, head: "vol", min: 0, max: 1, step: 0.01 },
  { i: 5, head: "Glide", min: 0, max: 4000, step: 1 },
  { i: 6, head: "Vib", flag: true },
];
const normNote = (n) => [
  Number(n[0]) || 0, Number(n[1]) || 0, Number(n[2]) || 0,
  n[3] || "sine", n[4] === undefined ? 0.2 : Number(n[4]), Number(n[5]) || 0, !!n[6],
];
const normCue = (notes) => (notes || []).map(normNote);
const sameCue = (a, b) => JSON.stringify(normCue(a)) === JSON.stringify(normCue(b));

export const GROUPS = [
  {
    title: "Theme",
    hint: "A theme also colours the board and the player colours – your own "
      + "colours are overwritten.",
    fields: [
      sel("UI.theme", "Theme", themeOptions(), "board"),
      chk("UI.animations", "Motion and animations"),
    ],
  },
  {
    title: "Screen",
    hint: "A tablet next to the board should not go dark in the middle of a leg.",
    fields: [
      chk("UI.wakeLock", "Keep the screen on while a game is open"),
    ],
  },
  {
    title: "Overlays", advanced: true,
    hint: "How long the large messages stay above the board.",
    fields: [
      num("UI.flashMs", "Player change and interim messages", 500, 20000, 100, "ms"),
      num("UI.resultMs", "Final message at the end of a game", 500, 40000, 500, "ms"),
      num("UI.chatPopMs", "Incoming chat message at the edge", 0, 60000, 500, "ms"),
    ],
  },
  {
    title: "Zoom on the hit", advanced: true,
    hint: "After every detected dart the board briefly zooms in.",
    fields: [
      num("BOARD.zoom.hold", "Hold time while zoomed", 0, 5000, 50, "ms"),
      num("BOARD.zoom.half", "Crop – smaller means closer", 0.05, 1, 0.05, ""),
      num("BOARD.zoom.inMs", "Zooming in", 0, 2000, 20, "ms"),
      num("BOARD.zoom.outMs", "Zooming out", 0, 2000, 20, "ms"),
    ],
  },
  {
    title: "Gameplay", advanced: true,
    fields: [
      num("UI.dartsPerTurn", "Darts per visit", 1, 6, 1, "", "game"),
      num("UI.undoSteps", "How far \"Undo\" goes back", 1, 200, 1, ""),
      num("UI.grabRadius", "Grab radius when moving a dart", 0.01, 0.25, 0.01, ""),
      num("UI.logLines", "Lines in the log beside the board", 3, 40, 1, ""),
    ],
  },
  {
    title: "Sound",
    fields: [num("SOUND.volume", "Volume", 0, 1, 0.05, "")],
  },
  {
    title: "Sound cues", advanced: true,
    hint: "A cue is a sequence of notes – expand it to edit. Every change "
      + "is played straight away; for that the sound in the top bar has to be on (♫).",
    fields: [
      cue("hit", "Hit"),
      cue("turn", "Visit done / player change"),
      cue("win", "Win"),
      cue("hurt", "Hit on the opponent (Fight Club)"),
      cue("heal", "Healing (Fight Club)"),
      cue("miss", "Miss"),
      cue("chat", "Chat message"),
    ],
  },
  {
    title: "Player colours",
    fields: [
      col("PLAYERS.colors.0", "Player A"),
      col("PLAYERS.colors.1", "Player B"),
      col("PLAYERS.colors.2", "Player C"),
      col("PLAYERS.colors.3", "Player D"),
    ],
  },
  {
    title: "Board", advanced: true,
    hint: "The colours live in the drawn image – it is rebuilt when they change.",
    fields: [
      col("BOARD.colors.bg", "Background", "board"),
      col("BOARD.colors.singleDark", "Single dark", "board"),
      col("BOARD.colors.singleLight", "Single light", "board"),
      col("BOARD.colors.ringDark", "Double/Triple dark", "board"),
      col("BOARD.colors.ringLight", "Double/Triple light", "board"),
      col("BOARD.colors.bullOuter", "Outer bull", "board"),
      col("BOARD.colors.bullInner", "Inner bull", "board"),
      col("BOARD.colors.label", "Numbers around the edge", "board"),
      col("BOARD.marker.fill", "Dart marker"),
      col("BOARD.marker.ink", "Number in the marker"),
      num("BOARD.marker.r", "Marker size", 0.015, 0.09, 0.005, ""),
    ],
  },
  {
    title: "Game mode defaults",
    hint: "A game's setup window opens with these values – every value can still be changed there.",
    fields: [
      sel("GAME.x01.start", "x01 – starting score", [301, 501, 701, 1001], "game"),
      chk("GAME.x01.doubleOut", "x01 – Double-Out", "game"),
      sel("GAME.lockout.start", "Lockout – starting score", [301, 501, 701], "game"),
      chk("GAME.lockout.doubleOut", "Lockout – Double-Out", "game"),
      sel("GAME.lockout.penalty", "Lockout – hitting the locked number",
        [["zero", "does not count"], ["bust", "busts the visit"]], "game"),
      sel("GAME.golf.holes", "Golf – holes", [9, 18], "game"),
      num("GAME.golf.miss", "Golf – points for a missed hole", 1, 12, 1, "", "game"),
      sel("GAME.fight.lives", "Fight Club – lives", [3, 5, 7, 10, 15], "game"),
      sel("GAME.fight.rotate", "Fight Club – switch fields every n rounds", [1, 2, 3, 5, [99, "never"]], "game"),
      num("GAME.boccia.rounds", "Boccia – rounds", 1, 20, 1, "", "game"),
      sel("GAME.paint.rounds", "Paint Battle – rounds per player", [2, 3, 4, 5], "game"),
      sel("GAME.conquest.rounds", "Conquest – rounds per player", [2, 3, 4], "game"),
      sel("GAME.tower.lives", "Tower Defence – castle lives", [10, 15, 20, 30], "game"),
      sel("GAME.tower.winWave", "Tower Defence – waves to win", [10, 15, 20], "game"),
      sel("GAME.tower.difficulty", "Tower Defence – difficulty",
        [["easy", "Easy"], ["medium", "Medium"], ["hard", "Hard"], ["hell", "Hell"]], "game"),
      sel("GAME.callshot.target", "Call Shot – target score", [150, 250, 400, 600], "game"),
      chk("GAME.callshot.lock", "Call Shot – hit fields burn out", "game"),
      sel("GAME.finish.rounds", "Finish Duel – rounds", [5, 10, 15, 20], "game"),
      sel("GAME.finish.range", "Finish Duel – finish range",
        [["doubles", "Doubles (2–40)"], ["standard", "Standard (41–98)"],
          ["big", "Big (99–170)"], ["mixed", "Mixed (2–170)"]], "game"),
      chk("GAME.finish.hint", "Finish Duel – suggest a route on the board", "game"),
      sel("GAME.blockparty.cycleMs", "Block Party – block changes every",
        [[1500, "fast – 1.5 s"], [2500, "normal – 2.5 s"], [4000, "relaxed – 4 s"]], "game"),
      sel("GAME.zombies.speed", "Zombies – speed",
        [["slow", "slow"], ["normal", "normal"], ["fast", "fast"]], "game"),
      sel("GAME.zombies.horde", "Zombies – horde", [[20, "20 zombies"], [40, "40 zombies"], [0, "endless"]], "game"),
      sel("GAME.zombies.lives", "Zombies – base lives", [5, 10, 20], "game"),
      sel("GAME.kaiju.floors", "Kaiju – floors per district", [3, 5, 8], "game"),
      sel("GAME.kaiju.rounds", "Kaiju – rounds", [5, 8, 12], "game"),
      sel("GAME.bubbles.limit", "Bubbles – time per visit", [[20, "20 s"], [30, "30 s"], [45, "45 s"]], "game"),
      sel("GAME.bubbles.rounds", "Bubbles – rounds", [5, 8, 10], "game"),
      sel("GAME.bomb.level", "Bomb – difficulty", [["easy", "easy"], ["medium", "medium"], ["hard", "hard"]], "game"),
      sel("GAME.bomb.secs", "Bomb – time per wire", [[15, "15 s"], [25, "25 s"], [40, "40 s"]], "game"),
      sel("GAME.bomb.lives", "Bomb – lives", [2, 3, 5], "game"),
      sel("GAME.bomb.rounds", "Bomb – rounds", [3, 5, 8], "game"),
      sel("GAME.quiz.secs", "Quiz Pot – time to answer", [[15, "15 s"], [25, "25 s"], [40, "40 s"]], "game"),
      sel("GAME.quiz.rounds", "Quiz Pot – rounds", [3, 5, 8], "game"),
      sel("GAME.tugofwar.goal", "Tug of War – distance to the line", [[150, "150 points"], [250, "250 points"], [400, "400 points"]], "game"),
      sel("GAME.tugofwar.rounds", "Tug of War – rounds", [5, 7, 10], "game"),
      sel("GAME.campaign.rounds", "Campaign – rounds", [5, 8, 12], "game"),
      sel("GAME.campaign.level", "Campaign – what counts", RING_LEVELS, "game"),
      sel("GAME.billiards.level", "Billiards – what counts", RING_LEVELS, "game"),
      sel("GAME.horserace.goal", "Horse Race – race length", [[10, "10 steps"], [15, "15 steps"], [20, "20 steps"]], "game"),
      sel("GAME.horserace.level", "Horse Race – what counts", RING_LEVELS, "game"),
      sel("GAME.connect4.level", "Four in a Row – what counts", RING_LEVELS, "game"),
      sel("GAME.testmatch.wickets", "Test Match – wickets per innings", [3, 5, 10], "game"),
      sel("GAME.vault.safe", "Vault – size", [["small", "small (20–50)"], ["bank", "Bank (51–100)"], ["reserve", "Central bank (101–170)"]], "game"),
      sel("GAME.vault.rounds", "Vault – rounds", [5, 8, 10], "game"),
      sel("GAME.highscore.rounds", "High Score – rounds", [5, 10, 20], "game"),
      chk("GAME.clock.jump", "Around the Clock – rings jump ahead", "game"),
      chk("GAME.clock.bull", "Around the Clock – bull at the end", "game"),
      sel("GAME.clock.level", "Around the Clock – what counts", RING_LEVELS, "game"),
      sel("GAME.shanghai.rounds", "Shanghai – rounds", [[7, "7 (1–7)"], [10, "10 (1–10)"], [20, "20 (1–20)"]], "game"),
      sel("GAME.tictactoe.legs", "Tic-Tac-Toe – games to win", [[1, "1 game"], [2, "2 games"], [3, "3 games"]], "game"),
      sel("GAME.tictactoe.level", "Tic-Tac-Toe – what counts", RING_LEVELS, "game"),
    ],
  },
  {
    title: "Your own game", advanced: true,
    hint: "The template describes the platform to an AI and leaves room for your own "
      + "game idea – copy, fill in, send.",
    fields: [act("prompt", "Prompt template", "Copy to clipboard")],
  },
];

const ALL = GROUPS.flatMap((g) => g.fields);
const fieldId = (path) => "set_" + path.replace(/\./g, "_");
const actId = (key) => "act_" + key;

/* Player colours are also used in the stylesheet (card border, aura, table header).
   So they also go to :root as CSS variables – once as hex and
   once as "r,g,b" for the semi-transparent places. */
export function applyPlayerColors() {
  PLAYERS.colors.forEach((hex, p) => {
    const rgb = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)).join(",");
    document.documentElement.style.setProperty(`--p${p}`, hex);
    document.documentElement.style.setProperty(`--p${p}rgb`, rgb);
  });
}

/* ---------- Form ---------- */
/* A cue: a collapsed row with buttons, inside it one row per note. */
function cueHtml(f) {
  const notes = normCue(getSetting(f.path));
  const cell = (n, row, c) => {
    const a = `data-row="${row}" data-col="${c.i}"`;
    if (c.wave) return `<select ${a}>` + WAVES.map((w) =>
      `<option${w === n[3] ? " selected" : ""}>${w}</option>`).join("") + `</select>`;
    if (c.flag) return `<input type="checkbox" ${a}${n[6] ? " checked" : ""}>`;
    return `<input type="number" ${a} value="${n[c.i]}" min="${c.min}" max="${c.max}" step="${c.step}">`;
  };
  return `<details class="cueBox" id="${fieldId(f.path)}">` +
    `<summary><span>${esc(f.label)}</span><span class="cueBtns">` +
    `<button type="button" class="ghost icon" data-act="play" title="Preview">▶</button>` +
    `<button type="button" class="ghost icon" data-act="add" title="Add a note">+</button>` +
    `<button type="button" class="ghost icon" data-act="del" title="Delete the last note">−</button>` +
    `<button type="button" class="ghost icon" data-act="reset" title="Reset this cue to default">↺</button>` +
    `</span></summary><table class="cueTable"><tr>` +
    COLS.map((c) => `<th>${esc(c.head)}</th>`).join("") + `</tr>` +
    notes.map((n, row) => `<tr>` + COLS.map((c) => `<td>${cell(n, row, c)}</td>`).join("") + `</tr>`).join("") +
    `</table></details>`;
}

function fieldHtml(f, showBadge) {
  if (f.type === "cue") return cueHtml(f);
  if (f.type === "action") {                        // no <label>: only the button should respond
    return `<div class="setRow"><span>${esc(f.label)}</span>` +
      `<span class="setIn"><button type="button" id="${actId(f.key)}">${esc(f.button)}</button></span></div>`;
  }
  const id = fieldId(f.path), v = getSetting(f.path);
  const badge = !showBadge ? ""
    : f.effect === "board" ? `<em class="tag">redraws board</em>`
    : f.effect === "game" ? `<em class="tag">from next game</em>` : "";
  let input;
  if (f.type === "check") {
    input = `<input type="checkbox" id="${id}"${v ? " checked" : ""}>`;
  } else if (f.type === "color") {
    input = `<input type="color" id="${id}" value="${esc(v)}">`;
  } else if (f.type === "select") {
    input = `<select id="${id}">` + f.options.map((o) => {          // o = value or [value, text]
      const [val, text] = Array.isArray(o) ? o : [o, o];
      return `<option value="${esc(val)}"${val == v ? " selected" : ""}>${esc(text)}</option>`;
    }).join("") + `</select>`;
  } else {
    input = `<input type="number" id="${id}" value="${v}" min="${f.min}" max="${f.max}" step="${f.step}">`;
  }
  return `<label class="setRow" title="Default: ${esc(defaultSetting(f.path))}">` +
    `<span>${esc(f.label)}${badge}</span>` +
    `<span class="setIn">${input}<i>${esc(f.unit || "")}</i></span></label>`;   // <i> even when empty: keeps the column straight
}

/* At the top is what you really adjust; everything technical (durations, zoom,
   sound cues, board colours ...) sits collapsed under "Advanced". */
function formHtml() {
  const group = (g) => {
    // If every field of a group has the same effect, the hint above says so –
    // then the badge on each row is left out.
    const mixed = g.fields.some((f) => f.effect !== g.fields[0].effect);
    return `<section class="setGroup"><h3>${esc(g.title)}</h3>` +
      (g.hint ? `<p class="hint">${esc(g.hint)}</p>` : "") +
      g.fields.map((f) => fieldHtml(f, mixed)).join("") + `</section>`;
  };
  return GROUPS.filter((g) => !g.advanced).map(group).join("") +
    `<details class="setAdv"><summary>Advanced</summary>` +
    GROUPS.filter((g) => g.advanced).map(group).join("") + `</details>`;
}

/* Take the value and only save what differs from the default. */
function persistPath(path, v, isCue) {
  setSetting(path, v);
  const map = savedSettings();
  const isDefault = isCue ? sameCue(v, defaultSetting(path)) : v === defaultSetting(path);
  if (isDefault) delete map[path]; else map[path] = v;
  saveSettings(map);
}
const persist = (f, v) => persistPath(f.path, v, f.type === "cue");

/* Adopt the theme colours that cannot live in the stylesheet:
   the drawn board and the player colours. Anyone who then changes
   single colours keeps them – until the next theme change. */
function adoptPalette(id) {
  const t = THEMES[id] || {};
  Object.entries(t.board || {}).forEach(([k, hex]) => persistPath("BOARD.colors." + k, hex));
  Object.entries(t.marker || {}).forEach(([k, hex]) => persistPath("BOARD.marker." + k, hex));
  (t.players || []).forEach((hex, p) => persistPath("PLAYERS.colors." + p, hex));
  applyPlayerColors();
}

/* Read the value from the field and keep it within bounds. */
function readField(f, el) {
  if (f.type === "check") return el.checked;
  if (f.type === "color") return el.value;
  if (f.type === "select") return isNaN(Number(el.value)) ? el.value : Number(el.value);
  const v = Number(el.value);
  if (!isFinite(v)) return getSetting(f.path);
  return Math.min(f.max, Math.max(f.min, v));
}

/* ---------- Public ---------- */
/* hooks: {onLive, onBoard} – from the caller, so this module does not need to know the games. */
export function initSettings(hooks = {}) {
  const box = $("settingsBody");
  box.innerHTML = formHtml();
  applyTheme(getSetting("UI.theme"));
  applyAnim(getSetting("UI.animations"));
  applyPlayerColors();

  ALL.forEach((f) => {
    if (f.type === "cue") return wireCue(f);
    if (f.type === "action") {
      const b = $(actId(f.key));
      b.onclick = () => hooks.onAction && hooks.onAction(f.key, b);
      return;
    }
    const el = $(fieldId(f.path));
    const apply = () => {
      const v = readField(f, el);
      if (f.type !== "color" && f.type !== "check") el.value = v;   // report the clamped value back
      persist(f, v);
      if (f.path.startsWith("PLAYERS.colors")) applyPlayerColors();
      if (f.path === "SOUND.volume") play("hit");
      if (f.path === "UI.animations") applyAnim(v);
      if (f.path === "UI.theme") {
        applyTheme(v);
        adoptPalette(v);
        initSettings(hooks);           // the form now shows the theme's colours
      }
      if (f.effect === "board") hooks.onBoard && hooks.onBoard();
      else hooks.onLive && hooks.onLive();
    };
    el.onchange = apply;
    if (f.type === "color") el.oninput = apply;
  });

  /* A cue: read the fields, save, play. The buttons rebuild the rows
     afterwards, which is why everything is wired up fresh. */
  function wireCue(f) {
    const box = $(fieldId(f.path));
    const rows = () => [...box.querySelectorAll("tr")].slice(1);
    const readNotes = () => rows().map((tr) => normNote(COLS.map((c) => {
      const el = tr.querySelector(`[data-col="${c.i}"]`);
      return c.flag ? el.checked : c.wave ? el.value : Number(el.value);
    })));
    const rebuild = (notes) => {
      persist(f, notes);
      box.outerHTML = cueHtml(f);
      $(fieldId(f.path)).open = true;
      wireCue(f);
      play(f.key);
    };

    box.querySelectorAll("input,select").forEach((el) => {
      el.onchange = () => { persist(f, readNotes()); play(f.key); };
    });
    box.querySelectorAll("[data-act]").forEach((b) => {
      b.onclick = (ev) => {
        ev.preventDefault();                       // otherwise the button collapses the cue
        const act = b.dataset.act;
        if (act === "play") return play(f.key);
        if (act === "reset") return rebuild(normCue(defaultSetting(f.path)));
        const notes = readNotes();
        if (act === "del") { if (notes.length > 1) notes.pop(); return rebuild(notes); }
        const last = notes[notes.length - 1] || [440, 0, 0.2, "sine", 0.25, 0, false];
        notes.push(normNote([last[0], +(last[1] + last[2] + 0.02).toFixed(2), last[2],
          last[3], last[4], 0, false]));
        rebuild(notes);
      };
    });
  }

  $("settingsReset").onclick = () => {
    resetSettings();
    initSettings(hooks);                 // rebuild the form with the defaults
    applyPlayerColors();
    hooks.onBoard && hooks.onBoard();
  };
}

export function openSettings() { $("settings").classList.add("show"); }
