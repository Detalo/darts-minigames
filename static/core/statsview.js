/* The statistics page: who played and won how often, the latest
   games, and the code for backup and other devices. The data comes
   from history.js; this file only shows it. */
import { $, esc } from "./dom.js";
import * as history from "./history.js";
import { qrSvg } from "./qr.js";
import { iconSvg } from "./icons.js";

let filter = "";                   // game id or "" for all
let shown = 20;                    // this many games are in the list
let reveal = false;                // code visible?
let who = "";                      // player in the chart (lower case)
let prefill = "";                  // code from a scanned QR code

const avg = (pts, d) => (d ? (pts / d * 3).toFixed(1) : "–");
const pct = (a, b) => (b ? Math.round(a / b * 100) + " %" : "–");
const when = (t) => new Date(t).toLocaleString("en-GB",
  { day: "2-digit", month: "2-digit", year: "2-digit", hour: "2-digit", minute: "2-digit" });

/* Added up per name. Wins only count in games with several
   players, otherwise every solo round would be a win. */
function players(list) {
  const m = new Map();
  list.forEach((e) => {
    (e.names || []).forEach((nm, p) => {
      const k = (nm || "").trim().toLowerCase();
      if (!k) return;
      const r = m.get(k) || { name: nm, games: 0, multi: 0, wins: 0, d: 0, pts: 0, on: 0 };
      const s = (e.p || [])[p] || {};
      r.games++;
      if (e.names.length > 1) { r.multi++; if (e.winner === p) r.wins++; }
      r.d += s.d || 0; r.pts += s.pts || 0; r.on += s.on || 0;
      m.set(k, r);
    });
  });
  return [...m.values()].sort((a, b) => b.games - a.games || b.wins - a.wins);
}

function statusHtml() {
  const s = history.syncStatus();
  const cls = { ok: "ok", err: "err", busy: "busy", off: "err" }[s.state] || "";
  return s.text ? `<span class="histSync ${cls}">${esc(s.text)}</span>` : "";
}

function playersHtml(list) {
  const rows = players(list);
  if (!rows.length) return "";
  return `<section class="histBlock"><h2>Players</h2><div class="histTableWrap"><table class="histTable">` +
    `<thead><tr><th>Name</th><th>Games</th><th>Wins</th><th>Win rate</th>` +
    `<th title="Points per three darts">3-dart avg</th><th title="Darts that landed on the board">on the board</th></tr></thead><tbody>` +
    rows.map((r) => `<tr><td>${esc(r.name)}</td><td>${r.games}</td><td>${r.multi ? r.wins : "–"}</td>` +
      `<td>${pct(r.wins, r.multi)}</td><td>${avg(r.pts, r.d)}</td><td>${pct(r.on, r.d)}</td></tr>`).join("") +
    `</tbody></table></div></section>`;
}

function gameHtml(e) {
  const ppl = (e.names || []).map((nm, p) => {
    const s = (e.p || [])[p] || {};
    const win = e.winner === p;
    return `<div class="histP${win ? " win" : ""}" style="--pc:var(--p${p})">` +
      `<b>${win ? iconSvg("trophy") + " " : ""}${esc(nm)}</b>` +
      (s.v !== "" && s.v !== undefined ? `<span class="v">${esc(s.v)}</span>` : "") +
      `<small>${s.i ? esc(s.i) + " · " : ""}avg ${avg(s.pts, s.d)}</small></div>`;
  }).join("");
  return `<article class="histGame">` +
    `<header><span class="t">${esc(e.title)}</span>${e.setup ? `<span class="s">${esc(e.setup)}</span>` : ""}` +
    `<time>${when(e.at)}</time>` +
    `<button class="ghost icon histDel" data-del="${esc(e.gid)}" title="Delete game from the history" aria-label="delete">×</button></header>` +
    `<p class="r"><b>${esc(e.main)}</b>${e.sub ? ` · ${esc(e.sub)}` : ""}</p>` +
    `<div class="histPs">${ppl}</div></article>`;
}

const key = (nm) => (nm || "").trim().toLowerCase();

/* ---------- Average over time ----------
   One dot per game (3-dart average), plus the rolling average of the last
   five games as a line - it shows the direction, the dots scatter. */
function chartHtml(list, rows) {
  const names = rows.filter((r) => r.d);
  if (!names.length) return "";
  if (!names.some((r) => key(r.name) === who)) who = key(names[0].name);
  const pts = list.slice().reverse().map((e) => {
    const p = (e.names || []).findIndex((nm) => key(nm) === who);
    const s = p < 0 ? null : (e.p || [])[p];
    return s && s.d ? { at: e.at, v: s.pts / s.d * 3 } : null;
  }).filter(Boolean);
  const pick = `<select id="histWho">${names.map((r) => `<option value="${esc(key(r.name))}"${key(r.name) === who ? " selected" : ""}>` +
    `${esc(r.name)}</option>`).join("")}</select>`;
  const head = `<div class="histBlockHead"><h2>Average over time</h2>${pick}</div>`;
  if (pts.length < 2) return `<section class="histBlock">${head}<p class="histEmpty small">The curve shows up here from two games on.</p></section>`;
  const W = 900, H = 230, L = 36, B = 22, T = 10, Rp = 10;
  const max = Math.max(20, Math.ceil(Math.max(...pts.map((p) => p.v)) / 20) * 20);
  const X = (i) => L + (W - L - Rp) * (pts.length === 1 ? 0.5 : i / (pts.length - 1));
  const Y = (v) => T + (H - T - B) * (1 - v / max);
  const grid = Array.from({ length: max / 20 + 1 }, (_, k) => k * 20).map((v) =>
    `<line x1="${L}" x2="${W - Rp}" y1="${Y(v)}" y2="${Y(v)}" class="g"/><text x="${L - 6}" y="${Y(v) + 4}" class="yl">${v}</text>`).join("");
  const roll = pts.map((_, i) => {
    const w = pts.slice(Math.max(0, i - 4), i + 1);
    return `${X(i).toFixed(1)},${Y(w.reduce((a, p) => a + p.v, 0) / w.length).toFixed(1)}`;
  }).join(" ");
  const dots = pts.map((p, i) => `<circle cx="${X(i).toFixed(1)}" cy="${Y(p.v).toFixed(1)}" r="3"><title>` +
    `${when(p.at)}: avg ${p.v.toFixed(1)}</title></circle>`).join("");
  const day = (t) => new Date(t).toLocaleDateString("en-GB", { day: "2-digit", month: "2-digit", year: "2-digit" });
  return `<section class="histBlock">${head}<div class="histChart"><svg viewBox="0 0 ${W} ${H}" role="img" ` +
    `aria-label="Average per game">${grid}<polyline points="${roll}" class="roll"/>${dots}` +
    `<text x="${L}" y="${H - 4}" class="xl">${day(pts[0].at)}</text>` +
    `<text x="${W - Rp}" y="${H - 4}" class="xl" text-anchor="end">${day(pts[pts.length - 1].at)}</text></svg>` +
    `<p class="histLegend"><i class="dot"></i>3-dart average per game <i class="line"></i>average of the last 5</p></div></section>`;
}

/* ---------- Head to head ----------
   Per pair all games in which both played; only which of the two
   won is counted. */
function versusHtml(list) {
  const m = new Map();
  list.forEach((e) => {
    const ns = e.names || [];
    if (ns.length < 2) return;
    for (let a = 0; a < ns.length; a++) for (let b = a + 1; b < ns.length; b++) {
      const [x, y] = [a, b].sort((i, j) => key(ns[i]).localeCompare(key(ns[j])));
      if (!key(ns[x]) || key(ns[x]) === key(ns[y])) continue;
      const k = key(ns[x]) + "\u0000" + key(ns[y]);
      const r = m.get(k) || { a: ns[x], b: ns[y], wa: 0, wb: 0, n: 0 };
      r.n++;
      if (e.winner === x) r.wa++; else if (e.winner === y) r.wb++;
      m.set(k, r);
    }
  });
  const rows = [...m.values()].sort((a, b) => b.n - a.n).slice(0, 12);
  if (!rows.length) return "";
  return `<section class="histBlock"><h2>Head to head</h2><div class="histVs">` + rows.map((r) => {
    const other = r.n - r.wa - r.wb;
    const lead = r.wa > r.wb ? "a" : r.wb > r.wa ? "b" : "";
    return `<div class="vs"><span class="${lead === "a" ? "lead" : ""}">${esc(r.a)}</span>` +
      `<b>${r.wa} : ${r.wb}</b><span class="${lead === "b" ? "lead" : ""}">${esc(r.b)}</span>` +
      `<small>${r.n} ${r.n === 1 ? "game" : "games"}${other ? ` · ${other} without a winner between the two` : ""}</small>` +
      `<i style="--a:${r.wa + r.wb ? r.wa / (r.wa + r.wb) * 100 : 50}%"></i></div>`;
  }).join("") + `</div></section>`;
}

/* ---------- Records per mode ----------
   General enough for every game: best average (from 9 darts on), best
   visit, win with the fewest darts, most wins. */
function recordsHtml(list) {
  const modes = new Map();
  list.forEach((e) => {
    const r = modes.get(e.game) || { title: e.title, n: 0, avg: null, hi: null, fast: null, wins: new Map() };
    r.n++;
    (e.names || []).forEach((nm, p) => {
      const s = (e.p || [])[p] || {};
      const v = s.d >= 9 ? s.pts / s.d * 3 : null;
      if (v !== null && (!r.avg || v > r.avg.v)) r.avg = { v, nm, at: e.at };
      if (s.hi && (!r.hi || s.hi > r.hi.v)) r.hi = { v: s.hi, nm, at: e.at };
    });
    if (e.winner !== null && e.winner !== undefined && e.names.length > 1) {
      const nm = e.names[e.winner], s = (e.p || [])[e.winner] || {};
      if (s.d && (!r.fast || s.d < r.fast.v)) r.fast = { v: s.d, nm, at: e.at };
      const w = r.wins.get(key(nm)) || { nm, v: 0 };
      w.v++; r.wins.set(key(nm), w);
    }
    modes.set(e.game, r);
  });
  if (!modes.size) return "";
  const cell = (x, f) => (x ? `<b>${f(x.v)}</b><small>${esc(x.nm)}${x.at ? " · " + new Date(x.at).toLocaleDateString("en-GB") : ""}</small>` : "–");
  const rows = [...modes.values()].sort((a, b) => b.n - a.n).map((r) => {
    const top = [...r.wins.values()].sort((a, b) => b.v - a.v)[0];
    return `<tr><td>${esc(r.title)}<small>${r.n} ${r.n === 1 ? "game" : "games"}</small></td>` +
      `<td>${cell(r.avg, (v) => v.toFixed(1))}</td><td>${cell(r.hi, (v) => v)}</td>` +
      `<td>${cell(r.fast, (v) => v + " darts")}</td><td>${cell(top, (v) => v + "×")}</td></tr>`;
  }).join("");
  return `<section class="histBlock"><h2>Records</h2><div class="histTableWrap"><table class="histTable histRec">` +
    `<thead><tr><th>Game</th><th title="from 9 darts in one game">best average</th><th title="the most points with three darts">best visit</th>` +
    `<th>fastest win</th><th>most wins</th></tr></thead><tbody>${rows}</tbody></table></div></section>`;
}

const link = (c) => `${location.origin}/#history=${c}`;

function codeHtml() {
  const c = history.code();
  return `<section class="histBlock histCode"><h2>Backup &amp; other devices</h2>` +
    `<p class="hint">Your history is stored encrypted on the server. Only someone with this code can read it – ` +
    `not the server and nobody else either. Write it down: if the browser data is deleted, ` +
    `this code brings the history back. Entered on another device, it shows the same history there.</p>` +
    `<div class="histCodeRow"><code>${reveal ? esc(history.pretty(c)) : "••••-••••-••••-••••-••••-••••-••"}</code>` +
    `<button class="ghost" data-act="reveal">${reveal ? "hide" : "Show code"}</button>` +
    `<button class="ghost" data-act="copy">copy</button></div>` +
    (reveal ? `<div class="histQr">${qrSvg(link(c), 5)}<p class="hint">Take a picture with your phone camera: ` +
      `the link opens Darts Minigames on the phone and offers to adopt this history. ` +
      `The code is behind the #, so it is not sent to the server.</p></div>` : "") +
    `<form class="histCodeRow" data-act="adopt"><input id="histCodeIn" placeholder="Code from another device" ` +
    `autocomplete="off" spellcheck="false"><button>adopt</button></form>` +
    `<p id="histCodeMsg" class="hint"></p></section>`;
}

export function renderStats() {
  const root = $("stats");
  if (!root || root.classList.contains("hidden")) return;
  const all = history.games();
  const modes = [...new Map(all.map((e) => [e.game, e.title])).entries()].sort((a, b) => a[1].localeCompare(b[1]));
  if (filter && !modes.some(([id]) => id === filter)) filter = "";
  const list = filter ? all.filter((e) => e.game === filter) : all;
  // The page is also redrawn on sync - the input and the message have to
  // survive that, otherwise a half-typed or scanned code is gone.
  const focus = document.activeElement && document.activeElement.id === "histCodeIn";
  const typed = $("histCodeIn") ? $("histCodeIn").value : "";
  const said = $("histCodeMsg") ? $("histCodeMsg").textContent : "";

  root.innerHTML = `<div class="histHead"><h1>Statistics</h1>${statusHtml()}` +
    (modes.length > 1 ? `<select id="histFilter"><option value="">all games (${all.length})</option>` +
      modes.map(([id, t]) => `<option value="${esc(id)}"${id === filter ? " selected" : ""}>${esc(t)} ` +
        `(${all.filter((e) => e.game === id).length})</option>`).join("") + `</select>` : "") +
    `</div>` +
    (all.length ? playersHtml(list) + chartHtml(list, players(list)) + versusHtml(list) + recordsHtml(list) +
      `<section class="histBlock"><h2>Latest games</h2><div class="histGames">${list.slice(0, shown).map(gameHtml).join("")}</div>` +
      (list.length > shown ? `<button class="ghost histMore" data-act="more">show ${Math.min(20, list.length - shown)} more</button>` : "") +
      `</section>`
      : `<p class="histEmpty">No games in the history yet. Every game played to the end lands here – ` +
        `with the winner, the final score and each player's average.</p>`) +
    codeHtml();

  $("histCodeIn").value = typed;
  $("histCodeMsg").textContent = said;
  if (focus) $("histCodeIn").focus();
  if (prefill) {
    $("histCodeIn").value = history.pretty(prefill);
    $("histCodeMsg").textContent = "Code from the QR code – with “adopt” this device shows the other one's history.";
    $("histCodeIn").scrollIntoView({ block: "center" });
    prefill = "";
  }
}

/* Called via the link from the QR code (#history=CODE). The code only
   goes into the field - it is adopted only on a click. */
export function fromLink() {
  const m = /^#history=([A-Za-z0-9-]+)$/.exec(location.hash);
  if (!m) return false;
  window.history.replaceState(null, "", location.pathname + location.search);
  prefill = history.clean(m[1]);
  return history.validCode(prefill);
}

export function initStats() {
  const root = $("stats");
  history.onChange(renderStats);
  root.addEventListener("change", (ev) => {
    if (ev.target.id === "histFilter") { filter = ev.target.value; shown = 20; renderStats(); }
    if (ev.target.id === "histWho") { who = ev.target.value; renderStats(); }
  });
  root.addEventListener("click", (ev) => {
    const del = ev.target.closest("[data-del]");
    if (del) {
      if (confirm("Delete this game from the history?")) history.remove(del.dataset.del);
      return;
    }
    const act = (ev.target.closest("button[data-act]") || {}).dataset;
    if (!act) return;
    if (act.act === "more") { shown += 20; renderStats(); }
    if (act.act === "reveal") { reveal = !reveal; renderStats(); }
    if (act.act === "copy") {
      const msg = $("histCodeMsg");
      navigator.clipboard.writeText(history.pretty(history.code()))
        .then(() => { msg.textContent = "Code copied."; }, () => { reveal = true; renderStats(); });
    }
  });
  root.addEventListener("submit", async (ev) => {
    ev.preventDefault();
    const v = history.clean($("histCodeIn").value);
    const msg = $("histCodeMsg");
    if (!history.validCode(v)) { msg.textContent = "The code has 26 characters (letters and digits, hyphens do not matter)."; return; }
    if (v === history.code()) { msg.textContent = "That is already this device's code."; return; }
    if (!confirm("Adopt this code? The games from here go into its history; " +
      "this device's previous code is then no longer needed.")) return;
    msg.textContent = "adopting …";
    try {
      await history.adoptCode(v);
      reveal = false;
      renderStats();
      $("histCodeMsg").textContent = "Adopted – this device now shows the same history as the other one.";
    } catch (e) {
      $("histCodeMsg").textContent = "That did not work: " + e.message;
    }
  });
}
