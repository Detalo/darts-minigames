/* Where the darts come from – four modes, one result.

   The rest of the platform sees none of this: whoever needs the board state
   subscribes with onState(), whoever needs the connection state with onLink().
   Both get exactly what they got before.

   Modes
     "manual" No board at all: the darts are clicked onto the board in the
               game. There is nothing to connect, so this mode reports link
               "manual" straight away and never delivers a board state – the
               game logic does not need one either, it has always accepted
               darts placed by hand (core/game.js, place/onDown).
     "direct"  The browser asks the Board Manager itself, every UI.pollMs.
               The target is an address: "192.168.0.10:3180" (http, port
               defaults to 3180 if none is given) or "https://board.example.com"
               if a TLS proxy sits in front of the board. The latter is needed
               as soon as Darts Minigames itself runs over https – otherwise the
               browser blocks the request as mixed content. See docs/CONNECTING.md.
     "webtool" and "agent" – the same transport twice: an agent on the home
               network reports the state outbound to Darts Minigames, and the
               browser reads it from there via SSE. In both cases the target is
               the agent ID. The only difference is who provides the agent: for
               the WebTool a bookmark that this page builds (so the ID comes from
               here), for the download a script next to the board (it shows the
               ID on start). Works in every browser.

   onLink delivers:
     { link: "disconnected"|"connecting"|"connected"|"error", mode, target, message, state }

   onState delivers the Board Manager's state object – unchanged, whichever
   transport brought it:
     throws[]    the darts currently in the board (layout see core/game.js)
     numThrows   their count according to the board
     status      the board's text, e.g. "Throw" or "Takeout in progress"
     event       last event, for display only
     running     is detection running?   connected  is the board attached?

   Important for the game logic: a takeout shows as throws being empty again –
   that is how the base recognises the end of a visit. */
import { UI } from "../config.js";

const stateSubs = [];
const linkSubs = [];

/* Does this page come over https? Only then can the browser get in the way
   of a direct connection to the board (mixed content). Served over http from
   the home network - the usual case when someone runs it at home - the page
   reaches the board in every browser, without a prompt. */
const SECURE = typeof location !== "undefined" && location.protocol === "https:";

export const onState = (fn) => stateSubs.push(fn);
export const onLink = (fn) => linkSubs.push(fn);

/* What the Board window offers. The texts live here so the window does not
   need to know anything about the transports. */
export const MODES = [
  {
    id: "manual",
    title: "By hand – no board",
    label: "",
    placeholder: "",
    hint: "Play without Autodarts at all: you place every dart yourself by "
      + "clicking the board. A click just off the board counts as a miss. "
      + "A placed dart can still be moved, “Undo” takes it away again – "
      + "and “Next” hands over to the next player.",
    manual: true,
  },
  {
    id: "direct",
    title: "Direct – board on the same Wi-Fi",
    label: "Board address",
    placeholder: "192.168.0.10:3180",
    maxTarget: 64,
    hint: "The simplest way if you are on the same Wi-Fi as your board: "
      + "this page asks the board directly. Nothing to download, nothing to start. "
      + (SECURE
        ? "Chrome and Edge ask once whether they may access devices on your "
          + "home network – just allow it. Firefox and Safari cannot do this "
          + "from an https page, so use the bookmark or an agent there. "
        : "")
      + "Enter the address you use to open your board at home – "
      + "usually something like 192.168.0.10:3180.",
  },
  {
    id: "webtool",
    title: "Bookmark – no download",
    label: "Agent ID",
    placeholder: "ABC12345",
    maxTarget: 16,
    viaAgent: true,
    // Here the agent ID is not set by a program but by this page: the
    // bookmark is built with it. So it is already in the field when the
    // window opens - see renderBookmark() in main.js.
    ownId: true,
    hint: "Nothing to download or install: you create a bookmark once and, "
      + "before playing, click it on your board's page. From then on it sends "
      + "your throws here. Works in every browser, including Firefox and Safari.",
    downloadTitle: "Set up the bookmark",
    downloadHint: "Drag it to the bookmarks bar once; after that one click there is enough.",
    downloads: [
      {
        id: "bookmark",
        title: "Bookmark",
        short: "any browser · nothing to download",
        systems: [],
        badge: "nothing to load",
        recommended: true,
        bookmarklet: true,
        // What the mode is already says in the hint above. Here only what is
        // special about it and what you notice while playing.
        when: "Why this works without a prompt and in every browser: you click "
          + "the bookmark right on your board's page, and from there it may simply "
          + "ask the board. The window with the board page must stay open. You "
          + "may put it in the background – your throws still arrive instantly. "
          + "Only Start, Stop and Reset may react a little slowly until you bring "
          + "the window back to the front.",
      },
    ],
  },
  {
    id: "agent",
    title: "Agent – download",
    label: "Agent ID",
    placeholder: "ABC12345",
    // The server accepts 6 to 16 characters (CODE_RE), the agents generate 8.
    // The field is limited to the maximum: no agent ID can be longer, and
    // anyone pasting one that is too long notices here rather than via an error.
    maxTarget: 16,
    viaAgent: true,
    // Keep it short: what each file does is described below with the files.
    hint: "A small program runs on the computer next to your board and sends "
      + "your throws here by itself. You set it up once, then start it with a "
      + "double-click before playing. Works in every browser – even when the "
      + "direct connection will not. Enter the agent ID the program shows you "
      + "when it starts.",
    // Where to get the files and what each one is for. Without this the guide
    // would say "get the script" and nobody would know where – the page
    // serves them itself.
    //
    // Only one variant is shown at a time. They all do the same, and Mac users
    // need not read what Windows needs: the window preselects by system,
    // switching takes one click.
    downloadTitle: "How your board reaches Darts Minigames",
    downloadHint: "Several variants that all do the same. Pick the one that suits "
      + "your computer – it is already preselected.",
    downloads: [
      {
        id: "shell",
        title: "Shell",
        short: "Mac and Linux · nothing to install",
        systems: ["mac", "linux"],
        recommended: true,
        when: "For Mac and Linux. Everything it needs is there out of the box – "
          + "you do not have to install anything.",
        files: [
          { name: "agent.sh", need: "the main file",
            what: "The program itself. It fetches your throws from the board and "
              + "sends them here; in the other direction it passes Start, Stop and "
              + "Reset on to the board. On start it shows you the agent ID that "
              + "goes into the field above." },
          { name: "start-agent-shell.command", need: "to double-click on a Mac",
            what: "Starts the program with a double-click. Needed once beforehand "
              + "so the Mac may open the file: in Terminal enter "
              + "chmod +x start-agent-shell.command. On Linux you do not need this "
              + "file, just start it directly with: sh agent.sh" },
        ],
      },
      {
        id: "powershell",
        title: "PowerShell",
        short: "Windows · nothing to install",
        systems: ["windows"],
        recommended: true,
        when: "For Windows. Everything it needs comes with Windows "
          + "already – you do not have to install anything.",
        files: [
          { name: "agent.ps1", need: "the main file",
            what: "The program itself. It fetches your throws from the board and "
              + "sends them here; in the other direction it passes Start, Stop and "
              + "Reset on to the board. On start it shows you the agent ID that "
              + "goes into the field above." },
          { name: "start-agent.cmd", need: "to double-click",
            what: "Starts the program. Double-clicking agent.ps1 itself would only "
              + "open the file in the editor – that is what this second file is "
              + "for. Both must be in the same folder." },
        ],
      },
      {
        id: "windows-package",
        title: "Windows package",
        short: "Windows · ready-made package, ~12 MB",
        systems: [],
        when: "A ready-made package with everything already inside: unzip, "
          + "double-click the starter, done. Nothing is installed, and nothing on "
          + "your computer changes permanently – delete the folder and it is all "
          + "gone again. Use it if you prefer a ready-made package to a single "
          + "program file.",
        files: [
          { name: "darts-minigames-agent-windows.zip", need: "everything is in here",
            what: "Unzip it completely first: right-click the file, then "
              + "“Extract All”. In the unzipped folder double-click "
              + "“start darts-minigames agent.cmd” – it does not run straight "
              + "from the ZIP file. On first start Windows may warn about an "
              + "unknown file; that is because no company stands behind this "
              + "program and has signed it. Click “More info” and then "
              + "“Run anyway” to continue." },
        ],
      },
      {
        id: "python",
        title: "Python",
        short: "all systems · Python must be installed",
        systems: [],
        when: "This variant learns of each throw a blink earlier than the others, "
          + "because it does not poll but is notified by the board. While "
          + "playing you will not notice the difference – so it is not worth "
          + "installing Python just for this. Use it if Python is already "
          + "running on your machine anyway.",
        files: [
          { name: "agent.py", need: "the main file",
            what: "The program itself. It sends your throws here and passes Start, "
              + "Stop and Reset on to the board. On start it shows you the agent ID "
              + "that goes into the field above." },
          { name: "board.py", need: "belongs with it",
            what: "The second part of the program, which agent.py needs on start. "
              + "Both files must be in the same folder, otherwise it will not "
              + "start." },
          { name: "start-agent.command", need: "to double-click on a Mac",
            what: "Starts the program with a double-click. Needed once beforehand "
              + "so the Mac may open the file: in Terminal enter "
              + "chmod +x start-agent.command." },
          { name: "start-agent-python.cmd", need: "to double-click on Windows",
            what: "Starts the program with a double-click. It finds Python itself "
              + "and tells you if none is installed." },
        ],
        links: [
          { label: "Download Python", href: "https://www.python.org/downloads/",
            note: "The official site. Important on Windows: when installing, tick "
              + "“Add python.exe to PATH”, otherwise Python will not be found "
              + "later." },
        ],
      },
    ],
  },
];

const STORE = "darts.link";

/* Each mode remembers its own target. There used to be only one for all:
   switching then left the board address in the field that expects an agent
   ID - and the ID generated by the WebTool overwrote the agent's. */
function load() {
  try {
    const v = JSON.parse(localStorage.getItem(STORE));
    if (v && v.mode) {
      const targets = v.targets || {};
      if (v.target && !targets[v.mode]) targets[v.mode] = v.target;   // old format
      return { mode: v.mode, targets };
    }
  } catch (e) { /* nothing saved, or a private window */ }
  let old = null;                                    // format from before the transports
  try { old = localStorage.getItem("boardHost"); } catch (e) { /* storage blocked */ }
  // First-time visitors usually have no board on the network: playable right away instead of "connecting ..."
  return { mode: old ? "direct" : "manual", targets: { direct: old || UI.defaultHost } };
}

function save() {
  try { localStorage.setItem(STORE, JSON.stringify(cfg)); } catch (e) { /* full / private */ }
}

let cfg = load();
export const mode = () => cfg.mode;
export const target = (id) => cfg.targets[id || cfg.mode] || "";
export const modeSpec = (id) => MODES.find((m) => m.id === (id || cfg.mode)) || MODES[0];
/* No board? Then there is nothing to connect and no board commands. */
/* Does this mode go through the agent relay? Download agent and WebTool only
   differ in how the agent ID comes about - in the browser both are the same
   SSE stream under that ID. */
export const isAgent = (id) => modeSpec(id).viaAgent === true;
export const isManual = (id) => modeSpec(id).manual === true;

/* ---------- Addresses ---------- */

/* "192.168.0.10" -> "http://192.168.0.10:3180", "https://board.x.de" stays.
   Without a scheme http is assumed, without a port the board's default port. */
export function baseUrl(t) {
  const s = String(t == null ? target() : t).trim().replace(/\/+$/, "");
  if (!s) return "";
  try {
    const u = new URL(/^https?:\/\//i.test(s) ? s : "http://" + s);
    if (!u.port && u.protocol === "http:") u.port = "3180";
    return u.origin;
  } catch (e) {
    return "";
  }
}

/* Does the address point to a device on the home network? Then the request
   may be announced with targetAddressSpace - see fetchOpts(). Recognised is
   what the spec lists as "local": the private IPv4 ranges, link-local,
   IPv6 ULA and anything under .local. A name like board.example.com does not
   count: what is behind it only the browser knows after resolving it. */
export function addressSpace(t) {
  let h;
  try { h = new URL(baseUrl(t)).hostname.replace(/^\[|\]$/g, ""); } catch (e) { return null; }
  // The same machine. The spec lists this as its own space - "local" would be
  // wrong here, and a wrong value makes the request fail.
  if (/^127\./.test(h) || h === "::1" || h === "localhost") return "loopback";
  if (/^10\./.test(h)
      || /^192\.168\./.test(h)
      || /^172\.(1[6-9]|2\d|3[01])\./.test(h)
      || /^169\.254\./.test(h)
      || /^f[cd][0-9a-f]{2}:/i.test(h)
      || /\.local$/i.test(h)) return "local";
  return null;
}

/* Convenience for anything that only wants to know: is this on our own network? */
export const localAddress = (t) => addressSpace(t) !== null;

/* The extra options for fetch.

   targetAddressSpace tells the browser in advance which network space this
   request goes to ("local" for the home network, "loopback" for the same
   machine). Chrome then asks the user for permission once - and exempts
   the request from the mixed-content block. That block was exactly why an
   https page could not reach an http board before.

   Nothing has to change on the board: the new Local Network Access has
   replaced the older scheme that still required a header from the device
   (Access-Control-Allow-Private-Network). Browsers that do not know the option
   skip it - an unknown entry in the fetch options has no effect according
   to the spec. */
function fetchOpts(extra) {
  const o = Object.assign({ mode: "cors" }, extra);
  const space = addressSpace();
  if (space) o.targetAddressSpace = space;
  return o;
}

/* true if the browser will block this request as mixed content.

   For a device on the home network that is no longer a sure verdict: Chrome
   lets the request through with the announcement above. So we only warn
   where no exception applies - for an http name outside the home network. */
export function mixedContent(t) {
  return location.protocol === "https:"
    && baseUrl(t).indexOf("http://") === 0
    && !localAddress(t);
}

/* ---------- State ---------- */

let snap = { link: "disconnected", mode: cfg.mode, target: target(), message: "", state: null };
let gen = 0;
let timer = null;
let es = null;

function set(link, message, state) {
  snap = {
    link, mode: cfg.mode, target: target(), message: message || "",
    state: state === undefined ? snap.state : state,
  };
  linkSubs.forEach((f) => f(snap));
  if (link === "connected" && snap.state) stateSubs.forEach((f) => f(snap.state));
}

export const snapshot = () => snap;

/* ---------- Connecting ---------- */

export function connect(next) {
  disconnect();
  if (next) {
    cfg.mode = next.mode || cfg.mode;
    cfg.targets[cfg.mode] = String(next.target || "").trim();
    save();
  }
  gen += 1;
  // By hand: nothing to open, nothing to poll. The state says so explicitly,
  // so the header does not report "disconnected" - here disconnected is not
  // an error but the choice made.
  if (isManual()) return set("manual", "");
  if (!target()) return set("error", "Still missing: " + (isAgent() ? "the agent ID" : "your board's address"), null);
  set("connecting", "");
  if (isAgent()) openAgent(gen);
  else openDirect(gen);
}

export function disconnect() {
  gen += 1;
  if (timer) { clearInterval(timer); timer = null; }
  if (es) { es.close(); es = null; }
  set("disconnected", "", null);
}

/* On load: if something was already set up, connect right away. */
export function start() {
  if (isManual() || target()) connect();
  else set("disconnected", "", null);
}

/* ---------- Transport: direct ---------- */

function openDirect(myGen) {
  const base = baseUrl();
  if (!base) return set("error", "Darts Minigames cannot make sense of this address – there is an example in grey in the field.", null);
  let failed = 0;

  let busy = false;      // one request at a time: a late answer must not overwrite a newer one
  const tick = async () => {
    if (myGen !== gen || busy) return;
    busy = true;
    try {
      const r = await fetch(base + "/api/state", fetchOpts({ cache: "no-store" }));
      if (!r.ok) throw new Error("Board answers with HTTP " + r.status);
      const d = await r.json();
      if (myGen !== gen) return;
      failed = 0;
      set("connected", "", d);
    } catch (e) {
      if (myGen !== gen) return;
      // A single dropout should not throw a running game off the display.
      if (snap.link === "connected" && (failed += 1) < 3) return;
      set("error", reason(e, base), null);
    } finally {
      busy = false;
    }
  };

  tick();
  timer = setInterval(tick, Math.max(120, UI.pollMs || 350));
}

/* For security reasons fetch only reports "Failed to fetch" – but the cause is
   almost always one of two, and the difference decides what to do. */
function reason(e, base) {
  const m = (e && e.message) || String(e);
  if (!/Failed to fetch|NetworkError|Load failed/i.test(m)) return m;
  if (mixedContent()) {
    return "The browser does not allow an insecure connection there from this "
      + "secure page. Use the address you open your board with at home – "
      + "or one of the two agents.";
  }
  return "Nothing answers at " + base + ". Is your board running, and is the address right?";
}

/* ---------- Transport: agent ---------- */

function openAgent(myGen) {
  const code = target().trim().toUpperCase();
  es = new EventSource("/api/stream?code=" + encodeURIComponent(code));
  es.onmessage = (ev) => {
    if (myGen !== gen) return;
    let d;
    try { d = JSON.parse(ev.data); } catch (e) { return; }
    if (!d.agent) return set("connecting", "waiting for the agent with ID " + code, null);
    // The agent reports in, but the board behind it does not: that is a state
    // of its own and not a missing connection – otherwise you look in the wrong place.
    if (d.board && d.board !== "connected") {
      return set(d.board === "error" ? "error" : "connecting",
        "The agent is there, its board "
        + (d.board === "error" ? "reports an error" : "is connecting")
        + (d.message ? ": " + d.message : ""), null);
    }
    set("connected", "", d.state || null);
  };
  es.onerror = async () => {
    if (myGen !== gen) return;
    const why = await agentReason(code);
    if (myGen === gen) set("error", why, null);
  };
}

/* EventSource never tells what went wrong. So ask once – otherwise every
   error reads "server gone", even a mistyped code. */
async function agentReason(code) {
  try {
    const r = await fetch("/api/state?code=" + encodeURIComponent(code), { cache: "no-store" });
    if (r.status === 400) {
      // The server accepts 6 to 16 characters (CODE_RE). This used to say
      // "4 to 12" - anyone following that got nowhere.
      return "Something is wrong with the ID \"" + code + "\" – it consists of "
        + "6 to 16 letters and digits. The agent shows it to you in its "
        + "window.";
    }
    if (r.ok) return "Connection interrupted, it will resume by itself in a moment";
    return "Darts Minigames reports an error (" + r.status + ")";
  } catch (e) {
    return "Darts Minigames itself cannot be reached right now – it is not your "
      + "agent. Try again in a moment.";
  }
}

/* ---------- Commands to the board ---------- */

/* start | stop | reset – the board expects PUT for start/stop and POST for reset. */
export async function boardCmd(cmd) {
  if (isManual()) throw new Error("without a connected board there is nothing to start or stop");
  if (isAgent()) {
    const r = await fetch("/api/cmd", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ code: target().trim().toUpperCase(), cmd }),
    });
    const d = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(d.error || "HTTP " + r.status);
    return d;
  }
  const r = await fetch(baseUrl() + "/api/" + cmd,
    fetchOpts({ method: cmd === "reset" ? "POST" : "PUT" }));
  if (!r.ok) throw new Error("your board reports an error (" + r.status + ")");
  return { ok: true };
}
