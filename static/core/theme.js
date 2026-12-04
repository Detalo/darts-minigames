/* Designs – die Oberflaeche in mehreren Anmutungen.

   Das Aussehen steckt in CSS-Variablen; jedes Design ist ein Block in style.css
   unter [data-theme="..."]. Hier stehen nur die Liste fuer das Einstellungsfenster
   und die Farben, die das CSS nicht setzen kann: die Scheibe ist ein gezeichnetes
   SVG aus config.js, und die Spielerfarben stehen ebenfalls dort (PLAYERS.colors).

   Ein neues Design: hier einen Eintrag, in style.css einen [data-theme]-Block. */

export const THEMES = {
  klassisch: {
    label: "Klassisch (dunkel)",
    players: ["#4ea1ff", "#f0b429"],
    board: {
      bg: "#0f1117", singleDark: "#1d1d1d", singleLight: "#e9dbb8",
      ringDark: "#c8202a", ringLight: "#1e8f4e", label: "#8b93a7",
      bullOuter: "#1e8f4e", bullInner: "#c8202a",
    },
    marker: { fill: "#ffffff", ink: "#12141a" },
  },
  neon: {
    label: "Neon",
    players: ["#00e5ff", "#ff3d7f"],
    board: {
      bg: "#06070d", singleDark: "#0d1020", singleLight: "#1b2540",
      ringDark: "#ff2d78", ringLight: "#00e5ff", label: "#7de7ff",
      bullOuter: "#00e5ff", bullInner: "#ff2d78",
    },
    marker: { fill: "#ffffff", ink: "#06070d" },
  },
  sonne: {
    label: "Sonnenuntergang",
    players: ["#ffc857", "#ff5d9e"],
    board: {
      bg: "#1a0f2b", singleDark: "#2a1840", singleLight: "#f7e3c5",
      ringDark: "#ff5d73", ringLight: "#ffa62b", label: "#ffd9a0",
      bullOuter: "#ffa62b", bullInner: "#ff5d73",
    },
    marker: { fill: "#fff3e6", ink: "#26100a" },
  },
  minze: {
    label: "Minze (hell)",
    players: ["#0ea472", "#f2820c"],
    board: {
      bg: "#eef4f1", singleDark: "#23413a", singleLight: "#ffffff",
      ringDark: "#e2574c", ringLight: "#0ea472", label: "#4b6c61",
      bullOuter: "#0ea472", bullInner: "#e2574c",
    },
    marker: { fill: "#12241d", ink: "#ffffff" },   // helle Scheibe braucht dunkle Marker
  },
};

export const themeIds = () => Object.keys(THEMES);
export const themeOptions = () => Object.entries(THEMES).map(([id, t]) => [id, t.label]);

/* Design setzen: mehr als ein Attribut am <html> ist es nicht – den Rest macht CSS. */
export function applyTheme(id) {
  document.documentElement.dataset.theme = THEMES[id] ? id : "klassisch";
}

/* Bewegung an oder aus. "off" stellt in style.css alle Animationen still;
   ein System, das wenig Bewegung wuenscht (prefers-reduced-motion), ebenfalls. */
export function applyAnim(on) {
  document.documentElement.dataset.anim = on ? "on" : "off";
}
