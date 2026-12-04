/* Themes – the interface in several looks.

   The look lives in CSS variables; every theme is a block in style.css
   under [data-theme="..."]. Here there is only the list for the settings window
   and the colours CSS cannot set: the board is an SVG drawn from config.js,
   and the player colours live there too (PLAYERS.colors).

   A new theme: one entry here, one [data-theme] block in style.css. */

export const THEMES = {
  classic: {
    label: "Classic (dark)",
    players: ["#4ea1ff", "#f0b429", "#e05ad8", "#34d1bf"],
    board: {
      bg: "#0f1117", singleDark: "#1d1d1d", singleLight: "#e9dbb8",
      ringDark: "#c8202a", ringLight: "#1e8f4e", label: "#8b93a7",
      bullOuter: "#1e8f4e", bullInner: "#c8202a",
    },
    marker: { fill: "#ffffff", ink: "#12141a" },
  },
  neon: {
    label: "Neon",
    players: ["#00e5ff", "#ff3d7f", "#b3ff3d", "#ffb13d"],
    board: {
      bg: "#06070d", singleDark: "#0d1020", singleLight: "#1b2540",
      ringDark: "#ff2d78", ringLight: "#00e5ff", label: "#7de7ff",
      bullOuter: "#00e5ff", bullInner: "#ff2d78",
    },
    marker: { fill: "#ffffff", ink: "#06070d" },
  },
  sun: {
    label: "Sun",
    players: ["#ffc857", "#ff5d9e", "#7ad3ff", "#b18cff"],
    board: {
      bg: "#1a0f2b", singleDark: "#2a1840", singleLight: "#f7e3c5",
      ringDark: "#ff5d73", ringLight: "#ffa62b", label: "#ffd9a0",
      bullOuter: "#ffa62b", bullInner: "#ff5d73",
    },
    marker: { fill: "#fff3e6", ink: "#26100a" },
  },
  mint: {
    label: "Mint (light)",
    players: ["#0ea472", "#f2820c", "#3b6fe0", "#c2409a"],
    board: {
      bg: "#eef4f1", singleDark: "#23413a", singleLight: "#ffffff",
      ringDark: "#e2574c", ringLight: "#0ea472", label: "#4b6c61",
      bullOuter: "#0ea472", bullInner: "#e2574c",
    },
    marker: { fill: "#12241d", ink: "#ffffff" },   // a light board needs dark markers
  },
};

export const themeIds = () => Object.keys(THEMES);
export const themeOptions = () => Object.entries(THEMES).map(([id, t]) => [id, t.label]);

/* Set the theme: it is no more than one attribute on <html> – CSS does the rest. */
export function applyTheme(id) {
  document.documentElement.dataset.theme = THEMES[id] ? id : "classic";
  // The browser's bar (Android, the installed app's title bar) takes the
  // theme's background, so it does not sit there as a foreign stripe.
  const meta = document.querySelector('meta[name="theme-color"]');
  const bg = getComputedStyle(document.documentElement).getPropertyValue("--bg").trim();
  if (meta && bg) meta.setAttribute("content", bg);
}

/* Motion on or off. "off" stops every animation in style.css;
   so does a system that asks for less motion (prefers-reduced-motion). */
export function applyAnim(on) {
  document.documentElement.dataset.anim = on ? "on" : "off";
}
