/* Die Bruecke als Lesezeichen - der Agent ohne Datei.
 *
 * Dieses Stueck laeuft nicht auf Darts Minigames, sondern auf der Seite des
 * Board-Managers (http://192.168.x.x:3180). Genau darin liegt der Witz: dort
 * ist es gleicher Ursprung wie das Board, also gibt es weder Mixed Content
 * noch eine Erlaubnisfrage des Browsers - und deshalb geht es auch in Firefox
 * und Safari, die Chromes Local Network Access nicht kennen.
 *
 * Es haengt an der WebSocket des Boards und meldet jeden Zustand an Darts Minigames.
 * Befehle (start/stop/reset) kommen als Antwort auf die eigene Meldung zurueck
 * und werden lokal ans Board geschickt - derselbe Handel wie beim Agenten.
 *
 * Warum WebSocket und nicht nachfragen: ein verstecktes Browserfenster darf
 * seine Zeitgeber auf einmal je Minute drosseln. Eine hereinkommende
 * WebSocket-Nachricht weckt die Seite dagegen sofort. Wuerfe kommen also auch
 * dann ohne Verzoegerung an, wenn der Mitspieler das Board-Fenster in den
 * Hintergrund legt. Nur die Knoepfe im Browser koennen dann traege werden,
 * denn ihr Rueckweg haengt am Herzschlag unten.
 *
 * Der Text dieser Datei wird von main.js geholt, die beiden Platzhalter unten
 * (Code und Zieladresse) werden ersetzt, und das Ganze wird zum
 * javascript:-Lesezeichen. Wer wissen will, was er sich da in die Leiste zieht,
 * kann die Datei unter /bruecke.js lesen.
 *
 * Die Platzhalter stehen mit Absicht nur an genau einer Stelle - in dieser
 * Beschreibung duerfen sie nicht noch einmal auftauchen, sonst ersetzt man
 * womoeglich den Kommentar statt der Zuweisung.
 */
(function () {
  var CODE = "__CODE__";
  var ZIEL = "__ZIEL__";

  /* Zweiter Klick beendet - sonst haengen mehrere Bruecken am selben Board. */
  if (window.__dartsMinigames) { window.__dartsMinigames.stop(); return; }

  var basis = location.origin;
  var ws = null, beendet = false, takt = null, anzeige = null;
  /* Der zuletzt gesehene Zustand. Der Herzschlag wiederholt ihn - schickte er
     stattdessen nichts, loeschte er auf dem Server jede Sekunde den Stand,
     und der Browser des Spielers saehe ein leeres Board. */
  var letzter = null;

  function zeige(text, farbe) {
    if (!anzeige) {
      anzeige = document.createElement("div");
      anzeige.style.cssText = "position:fixed;right:12px;bottom:12px;z-index:2147483647;"
        + "font:13px/1.4 system-ui,sans-serif;background:#12151c;color:#e8ecf4;"
        + "border:1px solid #39415380;border-radius:12px;padding:10px 14px;"
        + "box-shadow:0 10px 30px rgba(0,0,0,.45);max-width:280px";
      var zu = document.createElement("button");
      zu.textContent = "beenden";
      zu.style.cssText = "margin-left:10px;font:inherit;background:none;color:#4ea1ff;"
        + "border:0;cursor:pointer;text-decoration:underline";
      zu.onclick = function () { window.__dartsMinigames.stop(); };
      anzeige.appendChild(document.createElement("span"));
      anzeige.appendChild(zu);
      document.body.appendChild(anzeige);
    }
    anzeige.firstChild.textContent = "Darts Minigames " + CODE + " · " + text;
    anzeige.style.borderColor = farbe || "#39415380";
  }

  function melde(zustand, verbindung, nachricht) {
    return fetch(ZIEL + "/api/agent/state", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        code: CODE, state: zustand === undefined ? letzter : zustand,
        board: verbindung, message: nachricht || "",
      }),
    }).then(function (r) {
      if (!r.ok) throw new Error("Darts Minigames antwortet mit HTTP " + r.status);
      return r.json();
    }).then(function (d) {
      (d.cmds || []).forEach(function (b) {
        if (b !== "start" && b !== "stop" && b !== "reset") return;
        fetch(basis + "/api/" + b, { method: b === "reset" ? "POST" : "PUT" });
      });
    }).catch(function (e) {
      zeige("Darts Minigames nicht erreichbar", "#e0564a");
      throw e;
    });
  }

  function verbinde() {
    if (beendet) return;
    try {
      ws = new WebSocket(basis.replace(/^http/, "ws") + "/api/events?type=state");
    } catch (e) {
      zeige("kein Board auf dieser Seite", "#e0564a");
      return;
    }
    ws.onopen = function () {
      zeige("verbunden", "#3ecf8e");
      fetch(basis + "/api/state")
        .then(function (r) { return r.json(); })
        .then(function (s) { letzter = s; return melde(s, "connected"); })
        .catch(function () { /* der naechste Wurf bringt den Zustand ohnehin */ });
    };
    ws.onmessage = function (ev) {
      var o;
      try { o = JSON.parse(ev.data); } catch (e) { return; }
      if (o && o.type === "state" && o.data) {
        letzter = o.data;
        melde(o.data, "connected").catch(function () {});
      }
    };
    ws.onclose = function () {
      if (beendet) return;
      zeige("Board weg – neuer Versuch", "#e0a33a");
      letzter = null;
      melde(null, "error", "Verbindung zum Board verloren").catch(function () {});
      setTimeout(verbinde, 3000);
    };
  }

  /* Herzschlag: er traegt keine neuen Wuerfe (die kommen ueber die WebSocket),
     sondern haelt den Rueckweg fuer Start/Stop/Reset offen. */
  takt = setInterval(function () {
    if (!beendet && ws && ws.readyState === 1) melde(undefined, "connected").catch(function () {});
  }, 1000);

  window.__dartsMinigames = {
    stop: function () {
      beendet = true;
      clearInterval(takt);
      if (ws) { try { ws.close(); } catch (e) {} }
      if (anzeige) anzeige.remove();
      window.__dartsMinigames = null;
    },
  };

  zeige("verbinde …");
  verbinde();
})();
