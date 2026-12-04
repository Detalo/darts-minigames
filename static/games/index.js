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
import connect4 from "./connect4.js";
import blockparty from "./blockparty.js";
import zombies from "./zombies.js";
import kaiju from "./kaiju.js";
import bubbles from "./bubbles.js";
import ladder from "./ladder.js";
import bomb from "./bomb.js";
import snooker from "./snooker.js";
import quiz from "./quiz.js";
import tugofwar from "./tugofwar.js";
import campaign from "./campaign.js";
import billiards from "./billiards.js";
import horserace from "./horserace.js";
import testmatch from "./testmatch.js";
import vault from "./vault.js";
import highscore from "./highscore.js";
import halveit from "./halveit.js";
import clock from "./clock.js";
import shanghai from "./shanghai.js";
import tictactoe from "./tictactoe.js";

export const games = [
  // Classic
  x01, lockout, golf, finish, highscore, halveit, clock, shanghai,
  // Mini-games: territory and fights
  paint, conquest, campaign, fight, boccia, callshot, vault,
  // Table games and sports
  connect4, tictactoe, ladder, snooker, billiards, horserace, tugofwar, testmatch, quiz,
  // Arcade: against the clock, with action
  blockparty, zombies, bubbles, bomb, kaiju, tower,
];
export const byId = Object.fromEntries(games.map((g) => [g.id, g]));

export const MENU_GROUPS = [
  { id: "classic", title: "Classic games",
    hint: "Scoring, doubles, finishes – the standard games at the board." },
  { id: "mini", title: "Mini-games",
    hint: "Take territory, call your shots, knock off lives – head to head." },
  { id: "table", title: "Table games",
    hint: "Well-known games played with darts: Four in a Row, Snooker, Billiards, Horse Race." },
  { id: "arcade", title: "Arcade",
    hint: "Against the clock, with action: falling blocks, zombies, bubbles, bombs." },
];
