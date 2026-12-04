/* Sinnbilder fuer die Menue-Kacheln.

   Alles ist handgezeichnetes Inline-SVG – keine Schriftart, keine Bilddatei,
   kein Build-Schritt. Jedes Zeichen sitzt in einem 24x24-Feld und wird nur
   gestrichelt gezeichnet (stroke), damit es in jedem Design gleich gut
   aussieht; gefuellte Teile nutzen "currentColor".

   Ein Eintrag ist { art: "<SVG-Inhalt>", ton: "<Farb-Token aus style.css>" }.
   Der Ton faerbt das Zeichen und gruppiert die Modi grob nach Gefuehl:
     acc  = klassisch/rechnen     ok   = zielen/treffen
     err  = Kampf                 warn = Flaeche, Risiko, Ansage
   Ein Modus nennt in seiner Beschreibung nur den Namen: icon: "castle".
   Wer ein neues Zeichen braucht, legt es hier an – wer keines nennt oder ein
   unbekanntes, bekommt den Pfeil (dart) als Rueckfall. */

export const ICONS = {
  /* Runterzaehlen: abnehmende Balken und ein Pfeil nach unten (x01). */
  countdown: { ton: "acc", art:
    `<path d="M3 6h10M3 12h8M3 18h6"/><path d="M18 5v14M14.5 15.5 18 19l3.5-3.5"/>` },

  /* Verbotszeichen: durchgestrichener Kreis (Sperrzahl). */
  banned: { ton: "err", art:
    `<circle cx="12" cy="12" r="8.5"/><path d="M6 18 18 6"/>` },

  /* Farbtropfen (Farbschlacht). */
  drop: { ton: "warn", art:
    `<path d="M12 3c0 0-6.5 7.6-6.5 11.5a6.5 6.5 0 0 0 13 0C18.5 10.6 12 3 12 3z"/>
     <path d="M9 14.5a3 3 0 0 0 3 3" opacity=".6"/>` },

  /* Fahne im Loch (Dart-Golf). */
  flag: { ton: "ok", art:
    `<path d="M8 20.5V4"/><path d="M8 4.5 17.5 7.6 8 10.8z" fill="currentColor" stroke="none"/>
     <ellipse cx="8" cy="20.5" rx="4.2" ry="1.7"/>` },

  /* Gekreuzte Klingen mit Parierstange und Knauf (Fightclub). */
  swords: { ton: "err", art:
    `<path d="M4.8 19.2 17.5 6.5M19.2 19.2 6.5 6.5"/>
     <path d="M5.6 15.4 8.6 18.4M15.4 18.4 18.4 15.4"/>
     <circle cx="4.3" cy="19.7" r="1.2"/><circle cx="19.7" cy="19.7" r="1.2"/>` },

  /* Besetzte Felder (Eroberung). */
  claim: { ton: "warn", art:
    `<rect x="3.5" y="3.5" width="17" height="17" rx="3"/><path d="M12 3.5v17M3.5 12h17"/>
     <path d="M4.5 4.5h6.5v6.5H4.5zM13 13h6.5v6.5H13z" fill="currentColor" stroke="none" opacity=".45"/>` },

  /* Kugeln um ein Ziel (Boccia). */
  balls: { ton: "ok", art:
    `<circle cx="16.5" cy="7" r="1.8" fill="currentColor" stroke="none"/>
     <circle cx="8" cy="10" r="3.6"/><circle cx="15" cy="16.5" r="4.2"/>` },

  /* Burg mit Zinnen (Turmverteidigung). */
  castle: { ton: "err", art:
    `<path d="M4 20.5V9h3V6.3h3V9h4V6.3h3V9h3v11.5z"/>
     <path d="M10 20.5v-4.2a2 2 0 0 1 4 0v4.2"/>` },

  /* Sprechblase mit Ausrufezeichen (Ansage). */
  call: { ton: "warn", art:
    `<rect x="2.5" y="4" width="19" height="12.5" rx="2.5"/>
     <path d="M8 16.5v4l4.5-4"/><path d="M12 7.5v4"/>
     <circle cx="12" cy="13.6" r="1" fill="currentColor" stroke="none"/>` },

  /* Zielflagge (Finish-Duell). */
  checkered: { ton: "ok", art:
    `<path d="M5 20.5V3.5"/><path d="M5 4h14v7H5z"/>
     <path d="M5 4h3.5v3.5H5zM12 4h3.5v3.5H12zM8.5 7.5H12V11H8.5zM15.5 7.5H19V11h-3.5z"
       fill="currentColor" stroke="none"/>` },

  /* Fadenkreuz – zielen, pruefen, anvisieren (frei verwendbar). */
  crosshair: { ton: "mut", art:
    `<circle cx="12" cy="12" r="6.5"/><path d="M12 2.5v4M12 17.5v4M2.5 12h4M17.5 12h4"/>
     <circle cx="12" cy="12" r="1.6" fill="currentColor" stroke="none"/>` },

  /* Pfeil – der Rueckfall, wenn ein Modus kein Zeichen nennt. */
  dart: { ton: "acc", art:
    `<path d="M20.5 3.5 9 15M20.5 3.5l-1.2 5.4-4.2-.2M20.5 3.5l-5.4 1.2.2 4.2"/>
     <path d="M9 15l-1.8-1.8-3.7 5.5 5.5-3.7z"/>` },
};

/* Fertiges SVG fuer eine Kachel. Der Ton wird als Textfarbe gesetzt, damit
   "currentColor" in den gefuellten Teilen mitzieht. */
export function iconSvg(name) {
  const i = ICONS[name] || ICONS.dart;
  return `<svg class="ic" viewBox="0 0 24 24" aria-hidden="true" style="color:var(--${i.ton})">` +
    `<g fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" ` +
    `stroke-linejoin="round">${i.art}</g></svg>`;
}
