/* Icons for the menu tiles.

   Everything is hand-drawn inline SVG – no font, no image file,
   no build step. Each icon sits in a 24x24 box and is only drawn
   as strokes, so it looks equally good in every theme;
   filled parts use "currentColor".

   An entry is { art: "<SVG content>", tone: "<colour token from style.css>" }.
   The tone colours the icon and groups the modes roughly by feel:
     acc  = classic/counting     ok   = aiming/hitting
     err  = combat                warn = area, risk, calling shots
   A mode only names it in its description: icon: "castle".
   Need a new icon? Add it here – a mode that names none, or an
   unknown one, gets the dart as the fallback. */

export const ICONS = {
  /* Counting down: shrinking bars and an arrow pointing down (x01). */
  countdown: { tone: "acc", art:
    `<path d="M3 6h10M3 12h8M3 18h6"/><path d="M18 5v14M14.5 15.5 18 19l3.5-3.5"/>` },

  /* No-entry sign: a struck-through circle (Lockout). */
  banned: { tone: "err", art:
    `<circle cx="12" cy="12" r="8.5"/><path d="M6 18 18 6"/>` },

  /* Paint drop (Paint Battle). */
  drop: { tone: "warn", art:
    `<path d="M12 3c0 0-6.5 7.6-6.5 11.5a6.5 6.5 0 0 0 13 0C18.5 10.6 12 3 12 3z"/>
     <path d="M9 14.5a3 3 0 0 0 3 3" opacity=".6"/>` },

  /* Grid with counters (Four in a Row). */
  grid4: { tone: "warn", art:
    `<rect x="3" y="4" width="18" height="16" rx="2"/>
     <circle cx="8" cy="16" r="1.8" fill="currentColor"/><circle cx="12" cy="16" r="1.8" fill="currentColor"/>
     <circle cx="16" cy="16" r="1.8"/><circle cx="12" cy="11" r="1.8"/><circle cx="16" cy="11" r="1.8" fill="currentColor"/>` },

  /* Stacked blocks (Block Party). */
  blocks: { tone: "acc", art:
    `<path d="M4 20h16M4 20v-5h5v5M9 20v-5h5v5M14 20v-10h5v10M14 15h5M9 15v-5h5v5"/>` },

  /* Zombie head with a seam and outstretched arms (Zombies). */
  zombie: { tone: "err", art:
    `<circle cx="12" cy="8" r="4.5"/><path d="M10 7.2h.01M14 7.2h.01M10.2 10.2h3.6"/>
     <path d="M12 12.5v6M12 18.5l-3 3M12 18.5l3 3M12 14.5l-6.5-1M12 14.5l6.5-1"/>` },

  /* Monster head with spikes on its back (Kaiju). */
  kaiju: { tone: "err", art:
    `<path d="M5 20v-6a7 7 0 0 1 14 0v6"/><path d="M8 9 7 4l3 3 2-4 2 4 3-3-1 5"/><path d="M9.5 14h.01M14.5 14h.01M9 17.5h6"/>` },

  /* Three bubbles with a highlight (Bubbles). */
  bubbles: { tone: "ok", art:
    `<circle cx="9" cy="14" r="5.5"/><circle cx="17" cy="8" r="3.5"/><circle cx="17.5" cy="17.5" r="2.2"/><path d="M6.5 12.5a2.5 2.5 0 0 1 2-2"/>` },

  /* Ladder with rungs (Ladders). */
  ladder: { tone: "ok", art:
    `<path d="M8 3v18M16 3v18M8 7h8M8 11h8M8 15h8M8 19h8"/>` },

  /* Bomb with a fuse (Bomb). */
  bomb: { tone: "err", art:
    `<circle cx="10" cy="14" r="6.5"/><path d="M14.5 9.5 17 7M17 7l1.5-1.5M19 3.5l.5-1M21 6h1M20 4.5l1-.5"/>` },

  /* Cue and ball (Snooker). */
  cue: { tone: "ok", art:
    `<path d="M3 21 15 9"/><circle cx="18" cy="6" r="3"/><path d="M3 21l2-2" stroke-width="3"/>` },

  /* Speech bubble with a question mark (Quiz Pot). */
  quiz: { tone: "acc", art:
    `<path d="M4 5h16v11H9l-4 4v-4H4z"/><path d="M10 9a2 2 0 1 1 2.5 2c-.4.1-.5.4-.5.8v.4M12 14.2h.01"/>` },

  /* Rope with a knot between two lines (Tug of War). */
  rope: { tone: "warn", art:
    `<path d="M3 5v14M21 5v14"/><path d="M3 12c3-2 5 2 9 0s6-2 9 0"/><circle cx="12" cy="12" r="2" fill="currentColor"/>` },

  /* Two flags on a hill (Campaign). */
  flagpair: { tone: "warn", art:
    `<path d="M3 20c4-4 14-4 18 0"/><path d="M8 17V5l5 2.5L8 10M16 17V8l4 2-4 2"/>` },

  /* The eight ball (Billiards). */
  eightball: { tone: "ok", art:
    `<circle cx="12" cy="12" r="8.5"/><circle cx="12" cy="10.5" r="3.5"/><path d="M12 9.2a.9.9 0 1 1 0 1.8.9.9 0 1 1 0-1.8zM12 11a1.1 1.1 0 1 1 0 2.2A1.1 1.1 0 1 1 12 11z"/>` },

  /* Horse head (Horse Race). */
  horse: { tone: "ok", art:
    `<path d="M7 21v-5c-2-1-3-3-2-5l4-6 2-2 1 2 4 1c2 1 3 3 3 5l-3 1-2-2-3 3v8"/><path d="M13 7h.01"/>` },

  /* Cricket bat and ball (Test Match). */
  bat: { tone: "acc", art:
    `<path d="M4 20l2 0 9-9-2-2-9 9z"/><path d="M13 9l5-5 2 2-5 5"/><circle cx="18" cy="18" r="2.2"/>` },

  /* Safe with a dial (Vault). */
  safe: { tone: "warn", art:
    `<rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="12" cy="12" r="3.5"/><path d="M12 8.5V7M15.5 12H17M12 15.5V17M8.5 12H7M5 20v1.5M19 20v1.5"/>` },

  /* Trophy (High Score). */
  trophy: { tone: "acc", art:
    `<path d="M8 4h8v5a4 4 0 0 1-8 0z"/><path d="M8 6H5a3 3 0 0 0 3 4M16 6h3a3 3 0 0 1-3 4M12 13v4M8.5 20h7M10 17h4"/>` },

  /* Half-filled circle (Halve It). */
  half: { tone: "err", art:
    `<circle cx="12" cy="12" r="8.5"/><path d="M12 3.5v17a8.5 8.5 0 0 0 0-17z" fill="currentColor" stroke="none"/>` },

  /* Clock with hands (Around the Clock). */
  clock: { tone: "acc", art:
    `<circle cx="12" cy="12" r="8.5"/><path d="M12 7v5l3.5 2"/>` },

  /* Three hits stacked: S, D, T (Shanghai). */
  shanghai: { tone: "acc", art:
    `<path d="M12 3v18"/><circle cx="12" cy="6" r="1.6" fill="currentColor"/><circle cx="12" cy="12" r="2.4" fill="currentColor"/><circle cx="12" cy="18" r="3.2"/>` },

  /* Grid with X and O (Tic-Tac-Toe). */
  tictactoe: { tone: "acc", art:
    `<path d="M9 3v18M15 3v18M3 9h18M3 15h18"/><path d="M4.5 4.5l3 3M7.5 4.5l-3 3"/><circle cx="18" cy="18" r="1.7"/>` },

  /* Flag in the hole (Darts Golf). */
  flag: { tone: "ok", art:
    `<path d="M8 20.5V4"/><path d="M8 4.5 17.5 7.6 8 10.8z" fill="currentColor" stroke="none"/>
     <ellipse cx="8" cy="20.5" rx="4.2" ry="1.7"/>` },

  /* Crossed blades with crossguard and pommel (Fight Club). */
  swords: { tone: "err", art:
    `<path d="M4.8 19.2 17.5 6.5M19.2 19.2 6.5 6.5"/>
     <path d="M5.6 15.4 8.6 18.4M15.4 18.4 18.4 15.4"/>
     <circle cx="4.3" cy="19.7" r="1.2"/><circle cx="19.7" cy="19.7" r="1.2"/>` },

  /* Claimed fields (Conquest). */
  claim: { tone: "warn", art:
    `<rect x="3.5" y="3.5" width="17" height="17" rx="3"/><path d="M12 3.5v17M3.5 12h17"/>
     <path d="M4.5 4.5h6.5v6.5H4.5zM13 13h6.5v6.5H13z" fill="currentColor" stroke="none" opacity=".45"/>` },

  /* Balls around a target (Boccia). */
  balls: { tone: "ok", art:
    `<circle cx="16.5" cy="7" r="1.8" fill="currentColor" stroke="none"/>
     <circle cx="8" cy="10" r="3.6"/><circle cx="15" cy="16.5" r="4.2"/>` },

  /* Castle with battlements (Tower Defence). */
  castle: { tone: "err", art:
    `<path d="M4 20.5V9h3V6.3h3V9h4V6.3h3V9h3v11.5z"/>
     <path d="M10 20.5v-4.2a2 2 0 0 1 4 0v4.2"/>` },

  /* Speech bubble with an exclamation mark (Call Shot). */
  call: { tone: "warn", art:
    `<rect x="2.5" y="4" width="19" height="12.5" rx="2.5"/>
     <path d="M8 16.5v4l4.5-4"/><path d="M12 7.5v4"/>
     <circle cx="12" cy="13.6" r="1" fill="currentColor" stroke="none"/>` },

  /* Chequered flag (Finish Duel). */
  checkered: { tone: "ok", art:
    `<path d="M5 20.5V3.5"/><path d="M5 4h14v7H5z"/>
     <path d="M5 4h3.5v3.5H5zM12 4h3.5v3.5H12zM8.5 7.5H12V11H8.5zM15.5 7.5H19V11h-3.5z"
       fill="currentColor" stroke="none"/>` },

  /* Crosshair – aiming, checking, targeting (free to use). */
  crosshair: { tone: "mut", art:
    `<circle cx="12" cy="12" r="6.5"/><path d="M12 2.5v4M12 17.5v4M2.5 12h4M17.5 12h4"/>
     <circle cx="12" cy="12" r="1.6" fill="currentColor" stroke="none"/>` },

  /* Dart – the fallback when a mode names no icon. */
  dart: { tone: "acc", art:
    `<path d="M20.5 3.5 9 15M20.5 3.5l-1.2 5.4-4.2-.2M20.5 3.5l-5.4 1.2.2 4.2"/>
     <path d="M9 15l-1.8-1.8-3.7 5.5 5.5-3.7z"/>` },
};

/* Finished SVG for a tile. The tone is set as the text colour, so that
   "currentColor" in the filled parts follows it. */
export function iconSvg(name) {
  const i = ICONS[name] || ICONS.dart;
  return `<svg class="ic" viewBox="0 0 24 24" aria-hidden="true" style="color:var(--${i.tone})
">` +
    `<g fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" ` +
    `stroke-linejoin="round">${i.art}</g></svg>`;
}

/* Icons for the buttons in the bar – same box and stroke as the tiles,
   but in the button's own text colour. */
const BAR = {
  /* Corners pointing out: go full screen. */
  fullscreen: `<path d="M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5"/>`,
  /* Corners pointing in: leave full screen. */
  fullscreenExit: `<path d="M9 4v5H4M15 4v5h5M20 15h-5v5M4 15h5v5"/>`,
  /* Speaker with sound waves. */
  sound: `<path d="M4 9.5h3.5L12 5.5v13l-4.5-4H4z"/><path d="M15.5 9a4 4 0 0 1 0 6M18 6.5a7.5 7.5 0 0 1 0 11"/>`,
  /* Speaker, struck off. */
  soundOff: `<path d="M4 9.5h3.5L12 5.5v13l-4.5-4H4z"/><path d="M16 9.5l5 5M21 9.5l-5 5"/>`,
  /* Two sliders: the settings. */
  settings: `<path d="M4 7h8M18 7h2M4 17h2M12 17h8"/><circle cx="15" cy="7" r="2.5"/><circle cx="9" cy="17" r="2.5"/>`,
};

export function barIcon(name) {
  return `<svg class="barIc" viewBox="0 0 24 24" aria-hidden="true">` +
    `<g fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" ` +
    `stroke-linejoin="round">${BAR[name]}</g></svg>`;
}
