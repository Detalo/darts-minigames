/* The bridge as a bookmark - the agent without a file.
 *
 * This piece does not run on Darts Minigames but on the page of the
 * Board Manager (http://192.168.x.x:3180). That is the whole trick: there
 * it has the same origin as the board, so there is no mixed content and no
 * permission prompt from the browser - and that is why it also works in
 * Firefox and Safari, which do not know Chrome's Local Network Access.
 *
 * It listens on the board's WebSocket and reports every state to Darts Minigames.
 * Commands (start/stop/reset) come back as the answer to its own report
 * and are sent to the board locally - the same deal as with the agent.
 *
 * Why WebSocket and not polling: a hidden browser window may suddenly
 * throttle its timers to once a minute. An incoming WebSocket message,
 * on the other hand, wakes the page at once. So throws arrive without delay
 * even when the other player puts the board window in the background.
 * Only the buttons in the browser can get sluggish then, because their way
 * back depends on the heartbeat below.
 *
 * main.js fetches the text of this file, replaces the two placeholders below
 * (code and target address), and turns the whole thing into a
 * javascript: bookmark. Anyone who wants to know what they are dragging into
 * their bar can read the file at /bridge.js.
 *
 * The placeholders deliberately appear in exactly one place - they must not
 * show up again in this description, or the comment might be replaced
 * instead of the assignment.
 */
(function () {
  var CODE = "__CODE__";
  var TARGET = "__TARGET__";

  /* A second click stops it - otherwise several bridges hang on the same board. */
  if (window.__dartsMinigames) { window.__dartsMinigames.stop(); return; }

  var base = location.origin;
  var ws = null, stopped = false, beat = null, badge = null;
  /* The last state seen. The heartbeat repeats it - if it sent nothing
     instead, it would wipe the state on the server every second, and the
     player's browser would see an empty board. */
  var last = null;

  function show(text, paint) {
    if (!badge) {
      badge = document.createElement("div");
      badge.style.cssText = "position:fixed;right:12px;bottom:12px;z-index:2147483647;"
        + "font:13px/1.4 system-ui,sans-serif;background:#12151c;color:#e8ecf4;"
        + "border:1px solid #39415380;border-radius:12px;padding:10px 14px;"
        + "box-shadow:0 10px 30px rgba(0,0,0,.45);max-width:280px";
      var stopBtn = document.createElement("button");
      stopBtn.textContent = "stop";
      stopBtn.style.cssText = "margin-left:10px;font:inherit;background:none;color:#4ea1ff;"
        + "border:0;cursor:pointer;text-decoration:underline";
      stopBtn.onclick = function () { window.__dartsMinigames.stop(); };
      badge.appendChild(document.createElement("span"));
      badge.appendChild(stopBtn);
      document.body.appendChild(badge);
    }
    badge.firstChild.textContent = "Darts Minigames " + CODE + " · " + text;
    badge.style.borderColor = paint || "#39415380";
  }

  function report(state, link, message) {
    return fetch(TARGET + "/api/agent/state", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        code: CODE, state: state === undefined ? last : state,
        board: link, message: message || "",
      }),
    }).then(function (r) {
      if (!r.ok) throw new Error("Darts Minigames answered with HTTP " + r.status);
      return r.json();
    }).then(function (d) {
      (d.cmds || []).forEach(function (b) {
        if (b !== "start" && b !== "stop" && b !== "reset") return;
        fetch(base + "/api/" + b, { method: b === "reset" ? "POST" : "PUT" });
      });
    }).catch(function (e) {
      show("Darts Minigames unreachable", "#e0564a");
      throw e;
    });
  }

  function connect() {
    if (stopped) return;
    try {
      ws = new WebSocket(base.replace(/^http/, "ws") + "/api/events?type=state");
    } catch (e) {
      show("no board on this page", "#e0564a");
      return;
    }
    ws.onopen = function () {
      show("connected", "#3ecf8e");
      fetch(base + "/api/state")
        .then(function (r) { return r.json(); })
        .then(function (s) { last = s; return report(s, "connected"); })
        .catch(function () { /* the next throw brings the state anyway */ });
    };
    ws.onmessage = function (ev) {
      var o;
      try { o = JSON.parse(ev.data); } catch (e) { return; }
      if (o && o.type === "state" && o.data) {
        last = o.data;
        report(o.data, "connected").catch(function () {});
      }
    };
    ws.onclose = function () {
      if (stopped) return;
      show("board gone – retrying", "#e0a33a");
      last = null;
      report(null, "error", "Lost the connection to the board").catch(function () {});
      setTimeout(connect, 3000);
    };
  }

  /* Heartbeat: it carries no new throws (those come over the WebSocket),
     but keeps the way back open for start/stop/reset. */
  beat = setInterval(function () {
    if (!stopped && ws && ws.readyState === 1) report(undefined, "connected").catch(function () {});
  }, 1000);

  window.__dartsMinigames = {
    stop: function () {
      stopped = true;
      clearInterval(beat);
      if (ws) { try { ws.close(); } catch (e) {} }
      if (badge) badge.remove();
      window.__dartsMinigames = null;
    },
  };

  show("connecting …");
  connect();
})();
