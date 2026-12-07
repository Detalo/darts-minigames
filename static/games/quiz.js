/* Quiz Pot – throw first, then know. The three darts of a visit fill the
   pot (their points added up), the third picks the category: 1–10 and
   11–20 one of ten each, Bull is the joker (pot doubled, question from
   "Darts"), a miss also leads to "Darts". After the darts are pulled a
   question with four answers and a clock follows. Right: the pot is yours.
   Wrong or too late: gone.

   In the game state: after the visit g.quiz holds the open question, and
   the thrower stays on until it is answered (turnDarts() is 0 meanwhile,
   darts from the board do not count). Whoever was allowed to throw the
   visit may answer (mayThrow); the clock is triggered by the device in
   control (inControl). The question is picked at random when the visit
   ends and stored in g – so "undo" and online play see the same one. */
import { defineGame, shuffle } from "../core/game.js";
import { segOf, scoreOf } from "../core/board.js";
import { esc } from "../core/dom.js";
import { play } from "../core/sound.js";
import { GAME, UI } from "../config.js";
import { QUESTIONS, CATEGORIES } from "./quiz-questions.js";

const SHOW_MS = 2600;      // how long the answer stays on screen

export default defineGame({
  id: "quiz",
  title: "Quiz Pot",
  icon: "quiz",
  group: "table",
  players: [1, 4],
  blurb: "Three darts fill the pot, one question decides whether it is yours.",
  rules: [
    "The three darts of a visit fill the pot: their points added up.",
    "The third dart picks the category: " + CATEGORIES.map((c, i) => `${i + 1}/${i + 11} ${c}`).join(", ") + ".",
    "Bull with the third dart is the joker: the pot counts double and the question comes from \"Darts\". A third dart that misses also leads to \"Darts\", without the joker.",
    "Once the darts are pulled, the question comes with four answers. Whoever threw the visit answers – against the clock.",
    "Right: the pot goes into your bank. Wrong or too late: the pot is gone.",
    "After the last round the biggest bank wins.",
  ],
  setup: [
    { key: "secs", type: "select", label: "Time to answer", options: [[15, "15 s"], [25, "25 s"], [40, "40 s"]], def: GAME.quiz.secs },
    { key: "rounds", type: "select", label: "Rounds", options: [3, 5, 8], def: GAME.quiz.rounds },
  ],
  stats: [
    { key: "bank", kind: "big", init: 0 },
    { key: "info", kind: "small" },
  ],
  side: { title: "Answers", kind: "list" },

  newState() { return { bank: this.arr(0), round: 1, quiz: null, used: [], log: [] }; },

  startNote() { return "Throw first, then know"; },

  /* While a question is open, nobody throws. */
  turnDarts() { return this.g && this.g.quiz ? 0 : 3; },   // the third dart picks the category

  /* Undo only clears darts of the visit being thrown. Bringing back a past
     visit would bring back the moment before its question - and a fresh
     question to retry a wrong answer. */
  canStepBack() { return !!this.g && !this.g.quiz && this.mayThrow() && this.pending.length > 0; },

  /* ---------- Pot and category ---------- */
  evalTurn(darts) {
    const pot0 = darts.reduce((s, t) => s + scoreOf(t), 0);
    const third = darts[2];
    if (!third) return { pot: pot0, cat: null, joker: false };
    const s = segOf(third), n = s.number || 0;
    if (n === 25) return { pot: pot0 * 2, cat: 0, joker: true };
    if (!n || !s.multiplier) return { pot: pot0, cat: 0, joker: false };
    return { pot: pot0, cat: (n - 1) % 10, joker: false };
  },

  live() { return this.evalTurn(this.g.phase === "play" ? this.pending : []); },

  /* A question of the category not asked yet; if there is none, one from all. */
  pickQuestion(cat) {
    const g = this.g;
    let pool = QUESTIONS.map((q, i) => i).filter((i) => QUESTIONS[i].c === cat && !g.used.includes(i));
    if (!pool.length) pool = QUESTIONS.map((q, i) => i).filter((i) => !g.used.includes(i));
    if (!pool.length) { g.used = []; pool = QUESTIONS.map((q, i) => i); }
    const qi = pool[Math.floor(Math.random() * pool.length)];
    g.used.push(qi);
    const order = shuffle([0, 1, 2, 3]);
    return { qi, order };
  },

  /* ---------- Visit ---------- */
  onTurnEnd(darts) {
    const g = this.g;
    if (g.phase === "done" || g.quiz) return;
    const e = this.evalTurn(darts);
    const cat = e.cat === null ? 0 : e.cat;
    const { qi, order } = this.pickQuestion(cat);
    g.quiz = { p: g.thrower, pot: e.pot, joker: e.joker, cat, qi, order,
      deadline: Date.now() + g.secs * 1000, answer: null, at: 0 };
    this.render();
    this.flash(`Question for ${e.pot} points`, `${CATEGORIES[cat]}${e.joker ? " · Joker: pot doubled" : ""}`, 1600);
    play("turn");
  },

  /* Answer i (index in the order shown) or null = time is up. */
  answer(i) {
    const g = this.g, z = g.quiz;
    if (!z || z.answer !== null) return;
    z.answer = i === null ? -1 : z.order[i];
    z.at = Date.now();
    const right = z.answer === 0;          // answer 0 is always the correct one in the questions
    if (right) g.bank[z.p] += z.pot;
    g.log.unshift({ p: z.p, text: `${CATEGORIES[z.cat]}: ${right ? `right, +${z.pot}` : i === null ? "too late" : "wrong"}` });
    play(right ? "win" : "miss");
    this.render();
    setTimeout(() => { if (this.g === g && g.quiz === z) this.afterAnswer(); }, SHOW_MS);
  },

  afterAnswer() {
    const g = this.g, z = g.quiz;
    const p = z.p, right = z.answer === 0;
    g.quiz = null;
    const last = this.isLast(p);
    if (last && g.round >= g.rounds) {
      const w = this.leader(g.bank);
      return this.finish(w === null ? "Draw" : this.name(w) + " wins", this.stand(g.bank));
    }
    if (last) g.round++;
    g.thrower = this.after(p);
    this.next(this.name(g.thrower) + " to throw",
      `${this.name(p)}: ${right ? `right – +${z.pot}` : "the pot is gone"}`, "turn");
  },


  /* ---------- Question box and clock ---------- */
  init() {
    const host = this.el("Board");
    this.box$ = document.createElement("div");
    this.box$.className = "quizBox";
    host.appendChild(this.box$);
    this.box$.addEventListener("click", (ev) => {
      const b = ev.target.closest("button[data-i]");
      if (!b || !this.mayThrow()) return;
      if (!this.inControl()) return;
      this.answer(Number(b.dataset.i));
    });
    setInterval(() => {
      const g = this.g;
      if (!g || g.phase !== "play" || !g.quiz || g.quiz.answer !== null) return;
      const left = Math.ceil((g.quiz.deadline - Date.now()) / 1000);
      const clock = this.box$.querySelector(".quizClock");
      if (clock) clock.textContent = `${Math.max(0, left)} s`;
      if (left <= 0 && this.inControl()) this.answer(null);
    }, 200);
  },

  afterRender() {
    const g = this.g, z = g && g.quiz;
    if (!this.box$) return;
    this.box$.classList.toggle("show", !!z && g.phase === "play");
    if (!z) { this.box$.innerHTML = ""; this.box$._key = ""; return; }
    const key = JSON.stringify([z.qi, z.answer]);
    if (this.box$._key === key) return;
    this.box$._key = key;
    const q = QUESTIONS[z.qi];
    const done = z.answer !== null;
    const mine = this.mayThrow();
    this.box$.innerHTML =
      `<div class="quizHead"><span>${esc(CATEGORIES[z.cat])}${z.joker ? " · Joker" : ""}</span>` +
      `<b>${z.pot} points</b><span class="quizClock">${done ? "" : Math.max(0, Math.ceil((z.deadline - Date.now()) / 1000)) + " s"}</span></div>` +
      `<p class="quizQ">${esc(q.q)}</p><div class="quizA">` +
      z.order.map((k, i) => {
        const cls = done ? (k === 0 ? "right" : k === z.answer ? "wrong" : "") : "";
        return `<button type="button" data-i="${i}" class="${cls}"${done || !mine ? " disabled" : ""}>${esc(q.a[k])}</button>`;
      }).join("") + `</div>` +
      (done ? `<p class="quizRes">${z.answer === 0 ? `Right – ${esc(this.name(z.p))} gets ${z.pot}` : z.answer < 0 ? "Time is up – the pot is gone" : "Wrong – the pot is gone"}</p>`
        : mine ? "" : `<p class="quizRes">${esc(this.name(z.p))} is answering …</p>`);
  },

  /* ---------- Display ---------- */
  phaseText() { return this.g.phase === "done" ? "Game over" : `Round ${this.g.round} / ${this.g.rounds}`; },

  turnText() {
    const g = this.g;
    if (g.phase === "done") return this.winnerText(g.bank);
    if (g.quiz) return `${this.name(g.quiz.p)} is answering the question`;
    const e = this.live();
    return this.pending.length ? `Pot ${e.pot}` + (e.cat !== null ? ` · ${CATEGORIES[e.cat]}${e.joker ? " (Joker)" : ""}` : "")
      : "Fill the pot – dart 3 picks the category";
  },

  stat(p) {
    const g = this.g;
    const pot = g.phase === "play" && !g.quiz && p === g.thrower ? this.live().pot : 0;
    return { bank: g.bank[p], info: pot ? `Pot ${pot}` : g.quiz && g.quiz.p === p ? `playing for ${g.quiz.pot}` : "" };
  },

  sideHtml() { return this.g.log.slice(0, UI.logLines).map((l) => this.li(l.p, esc(l.text))).join(""); },

  box(t, i) {
    const pts = scoreOf(t);
    if (i < 2) return { main: pts || "–", sub: segOf(t).name || "", cls: pts ? "" : "dead" };
    const e = this.live();
    return { main: pts || "–", sub: e.joker ? "Joker" : CATEGORIES[e.cat] };
  },
});
