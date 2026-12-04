/* Alle Spielmodi – die Reihenfolge ist die Reihenfolge im Menue.
   Neuer Modus: Datei in games/ anlegen und hier eintragen. Mehr ist nicht noetig,
   HTML, Menue-Kachel und Regeln entstehen aus der Beschreibung im Modul.

   Die Kacheln stehen im Menue in Gruppen. Welche es gibt und wie sie heissen,
   steht unten in MENU_GROUPS; ein Modul waehlt seine Gruppe mit group: "..."
   in seiner Beschreibung. Wer nichts angibt, landet bei den Minispielen. */
import x01 from "./x01.js";
import sperre from "./sperre.js";
import farbe from "./farbe.js";
import golf from "./golf.js";
import fight from "./fight.js";
import erobern from "./erobern.js";
import boccia from "./boccia.js";
import tower from "./tower.js";
import ansage from "./ansage.js";
import finish from "./finish.js";

export const games = [x01, sperre, golf, finish, farbe, erobern, fight, boccia, tower, ansage];
export const byId = Object.fromEntries(games.map((g) => [g.id, g]));

export const MENU_GROUPS = [
  { id: "klassisch", title: "Klassische Spiele",
    hint: "Zählen, Doppel, Finishes – was am Brett üblich ist." },
  { id: "mini", title: "Minispiele",
    hint: "Ausgedachtes rund um die Scheibe: Flächen, Duelle, Verteidigung." },
];
