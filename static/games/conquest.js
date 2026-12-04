/* Conquest – territory duel.
   Every point on the board belongs to the player whose dart is closest to it
   (Voronoi partition). A dart right next to an opponent's cuts off that dart's
   territory; at the end the larger share wins. */
import { areaGame } from "../core/area.js";
import { svg } from "../core/dom.js";
import { GAME, PLAYERS } from "../config.js";

const C = GAME.conquest;
/* Player colours as [r,g,b] – read fresh for every frame so that a colour
   changed in the settings shows up on the map straight away. */
const rgbOf = () => PLAYERS.colors.map((h) =>
  [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16)));

export default areaGame({
  id: "conquest",
  title: "Conquest",
  icon: "claim",
  group: "mini",
  blurb: "Every point belongs to the nearest dart – the most territory wins.",
  task: "Take the most territory",
  roundOptions: [2, 3, 4],
  roundsDef: C.rounds,
  winVerb: "conquers the board",
  rules: [
    "A bull-off decides who throws first. Each player plays 2–4 rounds.",
    "The whole board is always divided up: every point belongs to the player whose dart is closest to it.",
    "The map is recalculated after every dart – a dart right next to someone else's cuts off its territory.",
    "Your own darts take territory from each other: spreading out pays, grouping does not.",
    "A dart off the board conquers nothing.",
    "Whoever holds the most territory at the end wins.",
  ],

  init() {
    this.cv = document.createElement("canvas");
    this.cv.width = this.cv.height = C.px;
    this.cx = this.cv.getContext("2d", { willReadFrequently: true });
    this.img = svg("image", { x: -1, y: -1, width: 2, height: 2, opacity: C.opacity });
  },

  /* Work out the territories: find the nearest dart for every pixel.
     With <= 30 darts a direct search is fast enough and easy to follow. */
  map(darts) {
    const n = C.px, s = n / 2;
    const own = new Int8Array(n * n).fill(-1);
    const hits = new Array(this.n()).fill(0);
    let total = 0;
    for (let y = 0; y < n; y++) {
      const py = -(y - s + 0.5) / s;                 // pixel -> board coordinate
      for (let x = 0; x < n; x++) {
        const px = (x - s + 0.5) / s;
        if (px * px + py * py > 1) continue;         // outside the board
        total++;
        let best = Infinity, who = -1;
        for (let i = 0; i < darts.length; i++) {
          const dx = darts[i].x - px, dy = darts[i].y - py;
          const d = dx * dx + dy * dy;
          if (d < best) { best = d; who = darts[i].p; }
        }
        own[y * n + x] = who;
        if (who >= 0 && who < hits.length) hits[who]++;
      }
    }
    return { own, area: hits.map((h) => h / Math.max(1, total)) };
  },

  count(darts) { return this.map(darts).area; },

  /* The map as an image over the board. */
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

    // mark darts already thrown with a small dot
    this.g.darts.forEach((d) => layer.appendChild(svg("circle", {
      cx: d.x, cy: -d.y, r: 0.018, fill: "#12141a", stroke: this.col(d.p), "stroke-width": 0.012,
    })));
  },

  markerFill() { return this.col(this.g.thrower); },
});
