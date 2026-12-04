/* All game modes – this order is the order in the menu.
   New mode: create a file in games/ and list it here. Nothing else is needed;
   the HTML, menu tile and rules come from the description in the module.

   The menu shows the tiles in groups. Which groups exist and what they are called
   is set in MENU_GROUPS below; a module picks its group with group: "..."
   in its description. A module without one ends up in the mini-games. */
import x01 from "./x01.js";
import lockout from "./lockout.js";
import paint from "./paint.js";
import golf from "./golf.js";
import fight from "./fight.js";
import conquest from "./conquest.js";
import boccia from "./boccia.js";
import tower from "./tower.js";
import callshot from "./callshot.js";
import finish from "./finish.js";

export const games = [x01, lockout, golf, finish, paint, conquest, fight, boccia, tower, callshot];
export const byId = Object.fromEntries(games.map((g) => [g.id, g]));

export const MENU_GROUPS = [
  { id: "classic", title: "Classic games",
    hint: "Scoring, doubles, finishes – the standard games at the board." },
  { id: "mini", title: "Mini-games",
    hint: "Invented games around the board: territory, duels, defence." },
];
