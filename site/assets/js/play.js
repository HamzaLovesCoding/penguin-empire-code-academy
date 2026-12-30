/* ============================================================================
   play.js · Quick review: a round of fast questions from finished lessons.

   The questions are read out of the lesson pages themselves, so there is no
   second copy to keep in step. Editing a lesson's question edits it here too.
   The best score and missed questions stay in this browser. They earn no
   credits, because the course pays exactly what the full card set costs.
   ============================================================================ */
(function () {
  "use strict";
  const C = window.COURSE, P = window.Progress, feel = window.PEfeel;
  const { PEsvg: svg, PEicons: I, PEurl: url, PEesc: esc } = window;
  const root = document.getElementById("play");
  const ROUND = 10;
  const SECONDS = 20;
  const BASE = 60, SPEED = 40;                // points per question, so a round is out of 1,000
  const KEY = "pe-review";
  // These only make sense beside the lesson's own example or simulator.
  const NEEDS_LESSON = /\b(sandbox|simulator|above|this lesson|the exercise)\b|\btrace [A-Z]\b/i;

  /* ------------------------------------------------------------- saved -- */
  function saved() {
    let s = {};
    try { s = JSON.parse(localStorage.getItem(KEY)) || {}; } catch {}
    return { best: Number(s.best) || 0, missed: Array.isArray(s.missed) ? s.missed : [] };
  }
  const save = (s) => { try { localStorage.setItem(KEY, JSON.stringify(s)); } catch {} };

  /* --------------------------------------------------------- questions -- */
  const shuffle = (list) => {
    const out = [...list];
    for (let i = out.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [out[i], out[j]] = [out[j], out[i]];
    }
    return out;
  };
  const pages = new Map();
  function questionsIn(lesson) {
    if (!pages.has(lesson.id)) {
      const load = fetch(url(lesson.href)).then((r) => {
        if (!r.ok) throw new Error(r.status);
        return r.text();
      }).then((html) => parse(lesson, html));
      // A dropped connection shouldn't stick. The next round tries again.
      load.catch(() => pages.delete(lesson.id));
      pages.set(lesson.id, load);
    }
    return pages.get(lesson.id);
  }
  function parse(lesson, html) {
    const doc = new DOMParser().parseFromString(html, "text/html");
    return [...doc.querySelectorAll('.challenge[data-kind="mcq"], .cp-q')].map((q, i) => {
      const options = [...q.querySelectorAll(".option")].map((o) => ({
        html: o.querySelector(".opt-text").innerHTML,
        right: o.hasAttribute("data-correct"),
        why: o.dataset.explain || "",
      }));
      const prompt = q.querySelector(".cp-prompt, .challenge-prompt");
      prompt?.querySelectorAll(".qn, a").forEach((el) => el.matches("a") ? el.replaceWith(...el.childNodes) : el.remove());
      const box = q.closest(".checkpoint, .challenge");
      const code = q.querySelector(".code pre code")?.textContent.trim();
      return { key: `${lesson.id}:${i}`, lesson, prompt, options, code, anchor: box.id };
    }).filter((q) => q.prompt && !NEEDS_LESSON.test(q.prompt.textContent) && q.options.some((o) => o.right));
  }

  const finished = () => C.readyList().filter((l) => P.isDone(l.id));

  async function deal(source) {
    let { missed } = saved();
    const done = finished();
    const pool = source === "sample" ? C.readyList().slice(0, 1)
      : source === "missed" ? C.readyList().filter((l) => missed.some((k) => k.startsWith(l.id + ":")))
      : source === "all" ? done : done.filter((l) => l.unitId === source);
    // Seven lessons cover a round of ten and keep the download small. Lessons
    // with a missed question come first, so those questions come back.
    const order = shuffle(pool).sort((a, b) => hasOwed(b) - hasOwed(a)).slice(0, 7);
    function hasOwed(l) { return missed.some((k) => k.startsWith(l.id + ":")); }
    const results = await Promise.allSettled(order.map(questionsIn));
    const sets = results.filter((r) => r.status === "fulfilled").map((r) => shuffle(r.value));
    if (!sets.length) throw new Error("No lessons loaded");
    // An edited lesson can lose a question. Forget it, or it's owed forever.
    order.forEach((l, i) => {
      if (results[i].status !== "fulfilled") return;
      const keys = new Set(results[i].value.map((q) => q.key));
      missed = missed.filter((k) => !k.startsWith(l.id + ":") || keys.has(k));
    });
    save({ ...saved(), missed });
    const owed = new Set(missed);
    if (source === "missed") return shuffle(sets.flat().filter((q) => owed.has(q.key))).slice(0, ROUND);
    const again = shuffle(sets.flat().filter((q) => owed.has(q.key))).slice(0, 4);
    const used = new Set(again);
    // One from each lesson in turn, so no single lesson fills the round.
    const fresh = [];
    for (let i = 0; sets.some((s) => s[i]); i++) sets.forEach((s) => s[i] && !used.has(s[i]) && fresh.push(s[i]));
    return shuffle([...again, ...fresh].slice(0, ROUND));
  }

  /* ------------------------------------------------------------- start -- */
  let source = "all";
  let turn = 0;                               // outdates timers and loads from an earlier screen
  function start(message = "") {
    turn++;
    document.onkeydown = null;
    const { best, missed } = saved();
    const done = finished();
    if (!done.length) {
      root.innerHTML = `<section class="play-card">
        <h1>Quick review</h1>
        <p class="play-lede">Ten fast questions from the lessons you’ve finished. Finish your first lesson to start building your deck.</p>
        ${message && `<p class="play-error" role="alert">${message}</p>`}
        <div class="play-actions">
          <a class="btn btn--primary" href="${url(C.readyList()[0].href)}">Start lesson 1</a>
          <button class="btn btn--ghost" type="button" data-play="sample">Try a sample round</button>
        </div>
      </section>`;
      return;
    }
    const units = C.tracks.flatMap((t) => t.units).filter((u) => u.lessons.some((l) => P.isDone(l.id)));
    if (source !== "all" && !units.some((u) => u.id === source)) source = "all";
    root.innerHTML = `<section class="play-card">
      <h1>Quick review</h1>
      <p class="play-lede">Ten questions. Answer fast for a speed bonus. Anything you miss comes back in a later round.</p>
      ${message && `<p class="play-error" role="alert">${message}</p>`}
      <label class="play-source">Questions from
        <select><option value="all">Everything I’ve finished (${done.length} ${done.length === 1 ? "lesson" : "lessons"})</option>
        ${units.map((u) => `<option value="${u.id}">Unit ${esc(u.num)}: ${esc(u.title)}</option>`).join("")}</select>
      </label>
      <div class="play-actions">
        <button class="btn btn--primary" type="button" data-play>${svg(I.play)} Start round</button>
        ${missed.length ? `<button class="btn btn--ghost" type="button" data-play="missed">Practice ${missed.length} missed</button>` : ""}
      </div>
      <p class="play-foot">${best ? `Your best is <b>${best}</b> out of 1,000. ` : ""}Reviews are for practice and don’t earn credits.</p>
    </section>`;
    const select = root.querySelector("select");
    select.value = source;
    select.addEventListener("change", () => { source = select.value; });
  }

  async function begin(from) {
    const mine = ++turn;
    root.innerHTML = `<section class="play-card is-loading" role="status">Shuffling questions…</section>`;
    let questions;
    try { questions = await deal(from); } catch {}
    if (mine !== turn) return;
    if (!questions) return start("Couldn’t load the questions. Check your connection and try again.");
    if (!questions.length) return start("There are no questions here yet. Pick another set.");
    play(questions, from);
  }

  /* ------------------------------------------------------------- round -- */
  function play(questions, from) {
    const results = [];
    let score = 0, run = 0, bestRun = 0;
    root.innerHTML = `<section class="play-round">
      <header class="play-top">
        <ol class="play-steps" aria-hidden="true">${questions.map(() => "<li></li>").join("")}</ol>
        <div class="play-status"><span data-at></span><span data-run></span><b data-score>0</b></div>
      </header>
      <div class="play-q"></div>
    </section>`;
    const el = (name) => root.querySelector(name);

    function ask(at) {
      const q = questions[at];
      const options = shuffle(q.options);
      el("[data-at]").textContent = `Question ${at + 1} of ${questions.length}`;
      root.querySelectorAll(".play-steps li")[at].className = "is-now";
      el(".play-q").innerHTML = `
        <div class="play-timer" aria-hidden="true"><i></i></div>
        <h1 class="play-prompt" tabindex="-1"></h1>
        ${q.code ? `<pre class="play-code"><code>${esc(q.code)}</code></pre>` : ""}
        <div class="play-options">${options.map((o, i) => `
          <button type="button" class="play-option"><kbd>${i + 1}</kbd><span>${o.html}</span></button>`).join("")}</div>
        <div class="play-after"><p role="status"></p></div>`;
      const prompt = el(".play-prompt");
      prompt.append(...q.prompt.cloneNode(true).childNodes);
      prompt.focus({ preventScroll: true });
      const top = root.getBoundingClientRect().top;
      if (top < 0) window.scrollBy({ top: top - 90, behavior: "instant" });

      const buttons = [...root.querySelectorAll(".play-option")];
      const began = performance.now();
      const timer = el(".play-timer i").animate([{ transform: "scaleX(1)" }, { transform: "scaleX(0)" }], { duration: SECONDS * 1000, fill: "forwards" });
      let answered = false;

      function answer(i) {
        if (answered || !buttons[i]) return;
        answered = true;
        timer.pause();
        const o = options[i];
        const left = Math.max(0, 1 - (performance.now() - began) / (SECONDS * 1000));
        const points = o.right ? BASE + Math.round(SPEED * left) : 0;
        score += points;
        run = o.right ? run + 1 : 0;
        bestRun = Math.max(bestRun, run);
        results.push({ q, ok: o.right });
        buttons.forEach((b, n) => {
          b.setAttribute("aria-disabled", "true");
          b.classList.add(options[n].right ? "is-right" : n === i ? "is-wrong" : "is-dim");
        });
        root.querySelectorAll(".play-steps li")[at].className = o.right ? "is-right" : "is-wrong";
        el("[data-score]").textContent = score;
        el("[data-run]").textContent = run > 1 ? `${run} in a row` : "";
        feel.sound(o.right ? "right" : "wrong", run);

        const s = saved();
        s.missed = s.missed.filter((k) => k !== q.key);
        if (!o.right) s.missed = [...s.missed, q.key].slice(-60);
        save(s);

        const last = at === questions.length - 1;
        const after = el(".play-after");
        after.className = "play-after " + (o.right ? "is-right" : "is-wrong");
        const text = after.querySelector("p");
        const lead = document.createElement("b");
        lead.textContent = o.right ? `+${points} ` : "Not quite. ";
        text.append(lead, o.why);
        const next = document.createElement("button");
        next.type = "button";
        next.className = "btn btn--primary";
        next.textContent = last ? "See results" : "Next";
        // Enter also picks an answer. Holding it must not skip the explanation.
        const from = performance.now();
        next.addEventListener("click", () => {
          if (performance.now() - from < 250) return;
          last ? finish() : ask(at + 1);
        });
        after.append(next);
        next.focus({ preventScroll: true });
        after.scrollIntoView({ block: "nearest", behavior: feel.calm() ? "instant" : "smooth" });
      }
      buttons.forEach((b, i) => b.addEventListener("click", () => answer(i)));
      document.onkeydown = (e) => {
        if (e.metaKey || e.ctrlKey || e.altKey || e.repeat || e.target.closest("input, select, textarea, dialog")) return;
        if (/^[1-9]$/.test(e.key)) answer(Number(e.key) - 1);
      };
    }

    function finish() {
      document.onkeydown = null;
      const right = results.filter((r) => r.ok).length;
      const wrong = results.filter((r) => !r.ok);
      const s = saved();
      // A short round can't reach 1,000, so it doesn't compete for the best.
      const counts = questions.length === ROUND && from !== "sample";
      const record = counts && score > s.best;
      const first = record && !s.best;
      if (record) save({ ...s, best: score });
      const share = right / questions.length;
      root.innerHTML = `<section class="play-card play-end">
        <h1 tabindex="-1">${share === 1 ? "Perfect round" : share >= .7 ? "Nice round" : "Round finished"}</h1>
        <p class="play-score">${score}<small> / ${(questions.length * (BASE + SPEED)).toLocaleString("en-US")}</small></p>
        ${record && !first ? `<p class="play-record">New best. You beat ${s.best}.</p>` : counts && !record && s.best ? `<p class="play-lede">Your best is ${s.best}.</p>` : ""}
        <dl class="play-stats">
          <div><dt>Right</dt><dd>${right} of ${questions.length}</dd></div>
          <div><dt>Best run</dt><dd>${bestRun} in a row</dd></div>
        </dl>
        <div class="play-actions">
          <button class="btn btn--primary" type="button" data-play="${from}">Play again</button>
          <button class="btn btn--ghost" type="button" data-start>Change questions</button>
        </div>
        ${wrong.length ? `<div class="play-missed"><h2>Worth another look</h2><ul></ul></div>` : ""}
      </section>`;
      const list = el(".play-missed ul");
      wrong.forEach(({ q }) => {
        const li = document.createElement("li");
        const p = document.createElement("p");
        p.append(...q.prompt.cloneNode(true).childNodes);
        const a = document.createElement("p");
        a.className = "play-answer";
        a.innerHTML = svg(I.check) + `<span>${q.options.find((o) => o.right).html}</span>`;
        const link = document.createElement("a");
        link.href = url(q.lesson.href);
        link.textContent = `Reread ${q.lesson.t}`;
        li.append(p, a, link);
        list.append(li);
      });
      el("h1").focus({ preventScroll: true });
      window.scrollTo({ top: 0, behavior: "instant" });
      if (share >= .7) {
        feel.sound("finish");
        feel.confetti(share === 1 || (record && !first) ? 160 : 70);
      }
    }

    ask(0);
  }

  root.addEventListener("click", (e) => {
    const go = e.target.closest("[data-play]");
    if (go) begin(go.dataset.play || source);
    else if (e.target.closest("[data-start]")) start();
  });
  // A sync can bring in finished lessons after load. Only the start screen cares.
  P.onChange(() => { if (root.querySelector(".play-source, [data-play=sample]") && !root.querySelector(".play-end")) start(); });
  start();
})();
