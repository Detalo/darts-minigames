/* Eroberung – Territorium-Duell.
   Jeder Punkt der Scheibe gehoert dem Spieler, dessen naechstliegender Pfeil dort
   steckt (Voronoi-Aufteilung). Ein Pfeil dicht neben einen gegnerischen schneidet
   diesem sein Gebiet ab; am Ende gewinnt der groessere Anteil. */
import { areaGame } from "../core/area.js";
import { svg } from "../core/dom.js";
import { GAME, PLAYERS } from "../config.js";

const C = GAME.erobern;
/* Spielerfarben als [r,g,b] – bei jedem Bild frisch gelesen, damit eine in den
   Einstellungen geaenderte Farbe sofort auf der Karte landet. */
const rgbOf = () => PLAYERS.colors.map((h) =>
  [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16)));

export default areaGame({
  id: "erobern",
  title: "Eroberung",
  icon: "claim",
  group: "mini",
  blurb: "Jeder Punkt der Scheibe gehört dem nächsten Pfeil – wer mehr Gebiet hält, gewinnt.",
  roundOptions: [2, 3, 4],
  roundsDef: C.rounds,
  winVerb: "erobert die Scheibe",
  rules: [
    "Ausbullen entscheidet, wer beginnt. Gespielt werden 2–4 Runden je Spieler.",
    "Die ganze Scheibe ist immer aufgeteilt: Jeder Punkt gehört dem Spieler, dessen Pfeil ihm am nächsten steckt.",
    "Nach jedem Wurf wird die Karte neu berechnet – ein Pfeil dicht neben einen gegnerischen schneidet diesem sein Gebiet ab.",
    "Eigene Pfeile nehmen sich gegenseitig Gebiet weg: verteilen lohnt sich, Häufeln nicht.",
    "Ein Pfeil neben die Scheibe erobert nichts.",
    "Wer am Ende mehr Gebiet hält, gewinnt.",
  ],

  init() {
    this.cv = document.createElement("canvas");
    this.cv.width = this.cv.height = C.px;
    this.cx = this.cv.getContext("2d", { willReadFrequently: true });
    this.img = svg("image", { x: -1, y: -1, width: 2, height: 2, opacity: C.opacity });
  },

  /* Gebiete berechnen: fuer jedes Pixel den naechstliegenden Pfeil suchen.
     Bei <= 30 Pfeilen ist die direkte Suche schnell genug und bleibt nachvollziehbar. */
  map(darts) {
    const n = C.px, s = n / 2;
    const own = new Int8Array(n * n).fill(-1);
    let a = 0, b = 0, total = 0;
    for (let y = 0; y < n; y++) {
      const py = -(y - s + 0.5) / s;                 // Pixel -> Board-Koordinate
      for (let x = 0; x < n; x++) {
        const px = (x - s + 0.5) / s;
        if (px * px + py * py > 1) continue;         // ausserhalb der Scheibe
        total++;
        let best = Infinity, who = -1;
        for (let i = 0; i < darts.length; i++) {
          const dx = darts[i].x - px, dy = darts[i].y - py;
          const d = dx * dx + dy * dy;
          if (d < best) { best = d; who = darts[i].p; }
        }
        own[y * n + x] = who;
        if (who === 0) a++; else if (who === 1) b++;
      }
    }
    return { own, area: [a / Math.max(1, total), b / Math.max(1, total)] };
  },

  count(darts) { return this.map(darts).area; },

  /* Karte als Bild ueber der Scheibe. */
  paint(layer) {
    const m = this.map(this.live());
    const rgb = rgbOf();
    const id = this.cx.createImageData(C.px, C.px), px = id.data;
    for (let i = 0; i < m.own.length; i++) {
      const w = m.own[i];
      if (w < 0) continue;
      px[i * 4] = rgb[w][0]; px[i * 4 + 1] = rgb[w][1]; px[i * 4 + 2] = rgb[w][2]; px[i * 4 + 3] = 255;
    }
    this.cx.putImageData(id, 0, 0);
    this.img.setAttribute("href", this.cv.toDataURL());
    layer.appendChild(this.img);

    // schon gesetzte Pfeile klein markieren
    this.g.darts.forEach((d) => layer.appendChild(svg("circle", {
      cx: d.x, cy: -d.y, r: 0.018, fill: "#12141a", stroke: this.col(d.p), "stroke-width": 0.012,
    })));
  },

  markerFill() { return this.col(this.g.thrower); },
});
