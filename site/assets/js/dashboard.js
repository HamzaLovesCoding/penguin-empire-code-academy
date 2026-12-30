/* ============================================================================
   dashboard.js · renders the student dashboard from the course manifest and
   the progress store. Read-only: nothing here writes to localStorage.

   Every number on the page is derived from {lessonId: completedAt} — the same
   record the sidebar ticks come from — so there is no second source of truth
   to drift.
   ============================================================================ */
(function () {
  "use strict";
  const C = window.COURSE;
  const P = window.Progress;
  const svg = window.PEsvg, I = window.PEicons, url = window.PEurl, esc = window.PEesc;
  const DAY = 864e5;

  const startOfDay = (t) => { const d = new Date(t); d.setHours(0, 0, 0, 0); return d.getTime(); };

  function relDay(ts) {
    const days = Math.round((startOfDay(Date.now()) - startOfDay(ts)) / DAY);
    if (days <= 0) return "Today";
    if (days === 1) return "Yesterday";
    if (days < 7) return `${days} days ago`;
    return new Date(ts).toLocaleDateString(undefined, { month: "short", day: "numeric" });
  }

  function model() {
    const rec = P.all();
    const lessons = C.allLessons();
    const done = lessons.filter((l) => rec[l.id]);
    // Timestamps only matter for history views; a malformed one still counts
    // as done everywhere else.
    const stamped = done.filter((l) => Number.isFinite(rec[l.id])).map((l) => ({ ...l, at: rec[l.id] }));
    const activity = P.nextActivity(rec);
    const next = activity?.isExam ? null : activity;

    const track = (id) => {
      const ls = lessons.filter((l) => l.trackId === id);
      return { total: ls.length, done: ls.filter((l) => rec[l.id]).length,
               ready: ls.filter((l) => l.ready), tr: C.tracks.find((t) => t.id === id) };
    };

    const units = [];
    C.tracks.forEach((tr) => tr.units.forEach((u) => {
      const r = u.lessons.filter((l) => l.ready);
      const n = r.filter((l) => rec[l.id]).length;
      units.push({ ...u, trackId: tr.id, n, total: u.lessons.length,
                   complete: r.length > 0 && n === r.length,
                   current: !!next && u.lessons.some((l) => l.id === next.id) });
    }));

    // Seven calendar days ending today.
    const today = startOfDay(Date.now());
    const week = Array.from({ length: 7 }, (_, i) => {
      const start = today - (6 - i) * DAY;
      return { start, n: stamped.filter((l) => l.at >= start && l.at < start + DAY).length };
    });

    return { rec, lessons, done, stamped, next, units, week, activity,
             java: track("java"), frc: track("frc"),
             currentTrack: activity?.trackId || "frc" };
  }

  /* ------------------------------------------------------------ pieces -- */
  const textLink = (href, label) =>
    `<a class="text-link" href="${url(href)}">${label}${svg("M5 12h14 M13 6l6 6-6 6")}</a>`;
  const plural = (n, word) => `${n} ${word}${n === 1 ? "" : "s"}`;

  // The card the page is built around: the lesson to open next, and where it
  // sits in its unit.
  function upNext(m) {
    if (m.activity?.isExam) {
      const ex = m.activity;
      const result = P.exam(ex.trackId);
      return `
        <section class="dcard up-card a-up" aria-labelledby="up-h">
          <div class="dcard-h"><h2 id="up-h">Up next</h2></div>
          <p class="up-t">${esc(ex.t)}</p>
          <p class="up-meta">All ${m[ex.trackId].total} lessons complete. ${result.attempted ? result.attempted + " of 25 graded" : "25 questions across 5 sections"}.</p>
          <div class="up-go"><a class="btn btn--primary" href="${url(ex.href)}">${svg(I.exam)} ${result.attempted ? "Resume" : "Take"} exam</a></div>
        </section>`;
    }
    if (!m.next) {
      return `
        <section class="dcard up-card a-up" aria-labelledby="up-h">
          <div class="dcard-h"><h2 id="up-h">Course complete</h2></div>
          <p class="up-t">Both phases finished</p>
          <p class="up-meta">All ${m.done.length} lessons and both exams complete. You can retry any section.</p>
          <div class="up-go"><a class="btn btn--primary" href="${url("/rewards.html")}">${svg(I.cards)} View rewards</a></div>
        </section>`;
    }
    const n = m.next;
    const first = !m.done.length;
    const unit = m.units.find((u) => u.current);
    const at = unit ? unit.lessons.findIndex((l) => l.id === n.id) : -1;
    const steps = unit ? unit.lessons.map((l) => {
      const st = m.rec[l.id] ? "is-done" : l.id === n.id ? "is-now" : "";
      return `<li class="${st}" title="${esc(l.t)}"></li>`;
    }).join("") : "";
    return `
      <section class="dcard up-card a-up" aria-labelledby="up-h">
        <div class="dcard-h"><h2 id="up-h">${first ? "Start here" : "Up next"}</h2></div>
        <p class="up-t">${esc(n.t)}</p>
        <p class="up-meta">Unit ${esc(n.unitNum)}, ${esc(n.unitTitle)}</p>
        ${n.dur || n.diff ? `<p class="up-meta">${[n.dur, n.diff?.toLowerCase()].filter(Boolean).map(esc).join(", ")}</p>` : ""}
        <div class="up-go"><a class="btn btn--primary" href="${url(n.href)}">${svg(I.play)} ${first ? "Start lesson 1" : "Continue lesson"}</a></div>
        ${unit ? `
        <div class="up-steps">
          <div class="up-steps-h"><span>Lesson ${at + 1} of ${unit.lessons.length} in this unit</span><span>${unit.n} done</span></div>
          <ol class="steps" aria-hidden="true">${steps}</ol>
        </div>` : ""}
      </section>`;
  }

  // The page around this already shows the overall percentage, so this column
  // is for what a student can do next besides the lesson.
  function reviewCard(m) {
    let s = {};
    try { s = JSON.parse(localStorage.getItem("pe-review")) || {}; } catch {}
    const missed = s.missed?.length || 0;
    const sub = !m.done.length ? "Finish a lesson to unlock its questions."
      : missed ? `${plural(missed, "question")} to win back.`
      : s.best ? `Your best is ${s.best} out of 1,000.` : "Ten fast questions from lessons you’ve finished.";
    return `
      <section class="dcard side-card a-rv" aria-labelledby="rv-h">
        <div class="dcard-h"><h2 id="rv-h">Quick review</h2></div>
        <p>${sub}</p>
        <a class="btn btn--ghost" href="${url("/play.html")}">${svg(I.bolt)} ${m.done.length ? "Play a round" : "Try a sample"}</a>
      </section>`;
  }

  function rewardCard() {
    const R = window.PErewards, state = R.snapshot();
    const left = R.packs.filter((p) => R.odds(p.id, state).size);
    const pack = R.affordable(state);
    const next = left[0];
    const short = next ? next.cost - state.balance : 0;
    const total = R.packs.length * 4 + R.milestones.length;
    const sub = !left.length ? "You’ve found every pack piece."
      : state.pending.size ? "Finish a lesson to unlock your reserved piece."
      : pack ? `${state.balance} credits, enough for a ${esc(pack.name)} pack.`
      : `${plural(Math.ceil(short / R.perLesson), "lesson")} to your next pack.`;
    return `
      <section class="dcard side-card a-rw" aria-labelledby="rw-h">
        <div class="dcard-h"><h2 id="rw-h">Rewards</h2><span class="dcard-meta">${state.cards}/${total} cards</span></div>
        <p>${sub}</p>
        <a class="btn ${pack ? "btn--primary" : "btn--ghost"}" href="${url("/rewards.html")}">${svg(I.cards)} ${pack ? "Open a pack" : "See your cards"}</a>
      </section>`;
  }

  function stats(m) {
    const thisWeek = m.week.reduce((a, d) => a + d.n, 0);
    const days = P.streak();
    const today = m.week.at(-1).n > 0;
    const pct = (t) => Math.round((t.done / Math.max(1, t.total)) * 100);
    const stat = (href, label, n, of, foot, unit) => `
      <a class="stat" href="${href[0] === "#" ? href : url(href)}">
        <span class="stat-t">${label}</span>
        <span class="stat-n">${n}<small>${unit || "/ " + of}</small></span>
        <span class="stat-foot">${foot}</span>
      </a>`;
    return `
      <section class="dcard stats a-st" aria-label="Your numbers">
        ${stat("/syllabus.html", "Lessons completed", m.done.length, m.lessons.length,
          thisWeek ? `${thisWeek} this week` : m.done.length ? "None yet this week" : "Your first one is waiting")}
        ${stat("/syllabus.html#java", "Phase 1, Java", m.java.done, m.java.total, `${pct(m.java)}% complete`)}
        ${stat("/syllabus.html#frc", "Phase 2, FRC robot", m.frc.done, m.frc.total, `${pct(m.frc)}% complete`)}
        ${stat("#ac-h", "Streak", days, 0,
          !days ? "Finish a lesson to start one" : today ? "Safe until tomorrow night" : "Finish a lesson today to keep it", days === 1 ? "day" : "days")}
      </section>`;
  }

  function activity(m) {
    const total = m.week.reduce((a, d) => a + d.n, 0);
    // A floor of three keeps one finished lesson from drawing a full-height bar.
    const max = Math.max(3, ...m.week.map((d) => d.n));
    const cols = m.week.map((d, i) => {
      const day = new Date(d.start).toLocaleDateString(undefined, { weekday: "short" });
      const full = new Date(d.start).toLocaleDateString(undefined, { weekday: "long" });
      return `<div class="act-col${i === 6 ? " is-today" : ""}" title="${esc(`${full}: ${plural(d.n, "lesson")}`)}">
          <div class="act-well">
            ${d.n ? `<span class="act-n">${d.n}</span>` : ""}
            <div class="act-bar" style="--h:${(d.n / max) * 100}%"></div>
          </div>
          <span class="act-day" aria-hidden="true">${i === 6 ? "Today" : day}</span>
        </div>`;
    }).join("");
    const desc = m.week.map((d) => `${new Date(d.start).toLocaleDateString(undefined, { weekday: "short" })} ${d.n}`).join(", ");
    return `
      <section class="dcard a-ac" aria-labelledby="ac-h">
        <div class="dcard-h"><h2 id="ac-h">This week</h2><span class="dcard-meta">${plural(total, "lesson")}</span></div>
        <div class="act" role="img" aria-label="Lessons finished per day, last 7 days: ${esc(desc)}">${cols}</div>
        ${total ? "" : `<p class="act-note">Finish a lesson and it shows up here, on the day you finished it.</p>`}
      </section>`;
  }

  function unitList(m) {
    const inTrack = m.units.filter((u) => u.trackId === m.currentTrack);
    const at = m.next ? inTrack.findIndex((u) => u.current) : inTrack.length - 1;
    // A window around the current unit: one behind for context, then what's ahead.
    const from = Math.max(0, Math.min(at - 1, inTrack.length - 5));
    const show = inTrack.slice(from, from + 5);
    const tr = C.tracks.find((t) => t.id === m.currentTrack);
    const rows = show.map((u) => {
      const state = u.complete ? "is-done" : u.current ? "is-current" : "";
      const nextIn = u.lessons.find((l) => l.ready && !m.rec[l.id]);
      const sub = u.complete ? "Complete"
        : u.current && nextIn ? `<b>${u.n} of ${u.total}</b>, next: ${esc(nextIn.t)}`
        : `${u.n} of ${u.total} lessons`;
      const first = u.lessons.find((l) => l.ready);
      const href = (u.current && nextIn ? nextIn : first)?.href;
      const inner = `<span class="drow-ic ${state}">${u.complete ? svg(I.check) : esc(u.num)}</span>
          <span class="drow-tx"><span class="drow-t">${esc(u.title)}</span><span class="drow-s">${sub}</span></span>`;
      return `<li>${href ? `<a class="drow" href="${url(href)}">${inner}</a>` : `<div class="drow">${inner}</div>`}</li>`;
    }).join("");
    return `
      <section class="dcard a-un" aria-labelledby="un-h">
        <div class="dcard-h"><h2 id="un-h">${esc(tr.tag)} units</h2>${textLink("/syllabus.html#" + tr.id, "All units")}</div>
        <ul class="dlist">${rows}</ul>
      </section>`;
  }

  function recent(m) {
    const list = [...m.stamped].sort((a, b) => b.at - a.at).slice(0, 4);
    const body = list.length
      ? `<ul class="dlist">${list.map((l) => `<li><a class="drow" href="${url(l.href)}">
            <span class="drow-ic">${esc(l.unitNum)}</span>
            <span class="drow-tx"><span class="drow-t">${esc(l.t)}</span><span class="drow-s">${esc(l.unitTitle)}</span></span>
            <span class="drow-when">${relDay(l.at)}</span></a></li>`).join("")}</ul>`
      : `<div class="dempty"><b>Nothing finished yet</b>Press “Mark as complete” at the end of a lesson and it lands here.</div>`;
    return `
      <section class="dcard a-rc" aria-labelledby="rc-h">
        <div class="dcard-h"><h2 id="rc-h">Recently completed</h2>${textLink("/syllabus.html", "Curriculum")}</div>
        ${body}
      </section>`;
  }

  function examCard(m) {
    const rows = C.tracks.map((tr) => {
      const ex = C.examFor(tr.id);
      if (!ex?.ready) return "";
      const r = P.exam(tr.id);
      const left = m[tr.id].total - m[tr.id].done;
      const status = r.complete ? "Personal best" : r.attempted ? `${r.attempted} of 25 graded`
        : left ? `${plural(left, "lesson")} left` : "Ready to start";
      return `<li><a class="drow" href="${url(ex.href)}">
        <span class="drow-tx"><span class="drow-t">${esc(tr.tag)}, ${tr.id === "java" ? "Java" : "FRC"}</span>
        <span class="drow-s">${status}</span></span>
        <span class="exam-value">${r.attempted ? r.score + "/" + r.attempted : ""}${svg(I.chevron)}</span>
      </a></li>`;
    }).join("");
    return `<section class="dcard exam-card a-ex" aria-labelledby="ex-h">
      <div class="dcard-h"><h2 id="ex-h">Phase exams</h2></div>
      <ul class="dlist">${rows}</ul>
    </section>`;
  }

  /* ------------------------------------------------------------ render -- */
  function render() {
    const root = document.getElementById("dash-root");
    if (!root) return;
    const m = model();
    const first = !m.done.length;
    root.innerHTML = `
      <header class="dash-head">
        <div>
          <h1>Dashboard</h1>
          <p>${first ? `${m.lessons.length} lessons take you from your first line of Java to code running on the competition robot.`
                     : "Pick up where you left off."}</p>
        </div>
        <div class="dash-actions">
          <a class="btn btn--ghost" href="${url("/syllabus.html")}">${svg(I.map)} Curriculum</a>
        </div>
      </header>
      <div class="dash-grid">
        ${upNext(m)}
        ${reviewCard(m)}
        ${rewardCard()}
        ${stats(m)}
        ${activity(m)}
        ${unitList(m)}
        ${recent(m)}
        ${examCard(m)}
      </div>`;
  }

  const start = () => {
    render();
    // Another tab or a device synced through the student's account can change
    // progress after load; show it without a reload.
    P.onChange(render);
  };
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start);
  else start();
})();
