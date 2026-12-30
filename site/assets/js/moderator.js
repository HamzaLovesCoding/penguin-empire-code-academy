/* ============================================================================
   moderator.js · the moderator page (site/moderator/).

   A moderator signs in with a normal site account that has been added to the
   `moderators` table (see supabase/migrations/20261210000000_moderators.sql).
   The database decides what this page can read: for anyone else the roster
   comes back empty and progress shows only their own rows.

   Two views share one data load:
     #            the team: summary, completion by lesson, the student list
     #student=x   one student in depth
   ========================================================================= */
import { createClient } from "https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.119.2/+esm";

const C = window.COURSE;
const BASE = (window.SITE_BASE || "").replace(/\/$/, "");
const url = (p) => BASE + p;
const CONFIG = window.SITE_SUPABASE || null;
// Same username scheme as account.js: Supabase wants an email, so a username
// becomes an address at a domain that can never receive mail.
const EMAIL_DOMAIN = "students.pe2551.invalid";
const USERNAME = /^[a-z0-9][a-z0-9_-]{2,23}$/;
const STEP_ITEM = /^check:(.+):(\d+)$/;
const DAY = 864e5;
const HEAT_WEEKS = 26; // about a school semester
const main = document.getElementById("main");
const barEnd = document.getElementById("mod-bar-end");

// Named checklists in the lessons, with how many steps each has. Keys are the
// lists' data-key attributes; a new checklist needs a line here to show up.
const CHECKLISTS = [
  { key: "penguinbot-project", t: "Create the PenguinBot project", lesson: "frc-wpilib-vscode", steps: 8 },
  { key: "revlib-install", t: "Make SparkMax resolve", lesson: "frc-vendordeps", steps: 7 },
  { key: "bring-up", t: "PenguinBot bring-up", lesson: "frc-game-tools", steps: 9 },
  { key: "pe2551.gameday.pit", t: "Game day: in the pit", lesson: "frc-game-day", steps: 5 },
  { key: "pe2551.gameday.field", t: "Game day: at the field", lesson: "frc-game-day", steps: 7 },
  { key: "pe2551.gameday.after", t: "Game day: after the match", lesson: "frc-game-day", steps: 2 },
];
const STEP_TOTAL = CHECKLISTS.reduce((n, c) => n + c.steps, 0);
const TRACK_SHORT = { java: "Java", frc: "FRC robot" };

/* ------------------------------------------------------------ helpers --- */
const I = {
  check: "M20 6 9 17l-5-5",
  chevron: "M9 6l6 6-6 6",
  back: "M15 6l-6 6 6 6",
  search: "M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14z M20 20l-4-4",
  refresh: "M20 11a8 8 0 1 0-2.3 5.7 M20 5v6h-6",
  download: "M12 4v11 M7 10l5 5 5-5 M5 20h14",
  close: "M6 6l12 12 M18 6 6 18",
  sun: "M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8z M12 2v2 M12 20v2 M4.9 4.9l1.4 1.4 M17.7 17.7l1.4 1.4 M2 12h2 M20 12h2 M4.9 19.1l1.4-1.4 M17.7 6.3l1.4-1.4",
  moon: "M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z",
  link: "M14 4h6v6 M10 14 20 4 M19 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1h5",
};
const svg = (d, cls = "") =>
  `<svg class="${cls}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${
    d.split("M").filter(Boolean).map((seg) => `<path d="M${seg.trim()}"/>`).join("")}</svg>`;
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
// Manifest titles are plain text, but a few carry entities; decode once before escaping.
const plain = (s) => { const t = document.createElement("textarea"); t.innerHTML = s; return t.value; };
const title = (l) => esc(plain(l.t));
const plural = (n, one, many = one + "s") => `${n} ${n === 1 ? one : many}`;
const sod = (t) => { const d = new Date(t); d.setHours(0, 0, 0, 0); return d.getTime(); };
const daysAgo = (t) => Math.round((sod(Date.now()) - sod(t)) / DAY);
const sameYear = (t) => new Date(t).getFullYear() === new Date().getFullYear();
const fmtDate = (t) => new Date(t).toLocaleDateString(undefined, { month: "short", day: "numeric", year: sameYear(t) ? undefined : "numeric" });
const fmtTime = (t) => new Date(t).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });
function ago(t) {
  if (!t) return "Never";
  const d = daysAgo(t);
  if (d <= 0) return "Today";
  if (d === 1) return "Yesterday";
  if (d < 7) return `${d} days ago`;
  if (d < 35) return `${plural(Math.round(d / 7), "week")} ago`;
  return fmtDate(t);
}
// Mid-sentence "today" is lowercase, but a date keeps its month capitalised.
const agoInline = (t) => ago(t).replace(/^(Never|Today|Yesterday)$/, (w) => w.toLowerCase());

/* -------------------------------------------------------------- theme --- */
function themeButton() {
  const dark = document.documentElement.dataset.theme === "dark";
  return `<button class="mod-icon" type="button" data-theme-toggle aria-label="Dark mode" aria-pressed="${dark}">${svg(dark ? I.sun : I.moon)}</button>`;
}
document.addEventListener("click", (e) => {
  const btn = e.target.closest("[data-theme-toggle]");
  if (!btn) return;
  const next = document.documentElement.dataset.theme === "dark" ? "light" : "dark";
  document.documentElement.dataset.theme = next;
  try { localStorage.setItem("pe-theme", next); } catch {}
  btn.outerHTML = themeButton();
  document.querySelector("[data-theme-toggle]")?.focus();
});

/* -------------------------------------------------------------- model --- */
const LESSONS = C.allLessons();
const READY = LESSONS.filter((l) => l.ready);
const LESSON = new Map(LESSONS.map((l) => [l.id, l]));
const ORDER = new Map(C.activities().map((a, i) => [a.id, i]));
CHECKLISTS.sort((a, b) => (ORDER.get(a.lesson) ?? 0) - (ORDER.get(b.lesson) ?? 0));

function buildStudents(roster, rows) {
  const by = new Map();
  for (const r of roster) {
    by.set(r.user_id, {
      id: r.user_id,
      name: USERNAME.test(r.username) ? r.username : r.user_id,
      isMod: !!r.is_moderator,
      joined: Date.parse(r.joined_at),
      lastSignIn: r.last_sign_in_at ? Date.parse(r.last_sign_in_at) : null,
      lessons: {}, steps: Object.create(null),
    });
  }
  for (const row of rows) {
    const s = by.get(row.user_id);
    if (!s || !row.completed_at) continue;
    const at = Date.parse(row.completed_at);
    const m = STEP_ITEM.exec(row.item_id);
    if (m) (s.steps[m[1]] ||= {})[m[2]] = at;
    else if (LESSON.has(row.item_id)) s.lessons[row.item_id] = at;
  }
  return [...by.values()].map(derive);
}

function derive(s) {
  const done = READY.filter((l) => s.lessons[l.id]);
  const tracks = {};
  for (const tr of C.tracks) {
    const all = READY.filter((l) => l.trackId === tr.id);
    const n = all.filter((l) => s.lessons[l.id]).length;
    const exam = C.examResult(tr.id, (key) => Object.keys(s.steps[key] || {}).map(Number));
    tracks[tr.id] = { exam, done: n, total: all.length, pct: Math.round((n / Math.max(1, all.length)) * 100) };
  }
  const checklists = CHECKLISTS.map((c) => {
    const ticked = Object.keys(s.steps[c.key] || {}).map(Number).filter((n) => n < c.steps);
    return { ...c, done: ticked.length, ticked: new Set(ticked) };
  });
  const times = [
    ...Object.values(s.lessons),
    ...Object.entries(s.steps).filter(([k]) => !["pack-cards", "saved-cards"].includes(k) && !k.startsWith("credited."))
      .flatMap(([, o]) => Object.values(o)),
  ];
  const lastActive = times.length ? Math.max(...times) : null;
  const weekStart = sod(Date.now()) - 6 * DAY;
  return {
    ...s,
    done: done.length,
    tracks,
    next: C.nextActivity(s.lessons, (track) => tracks[track].exam.complete),
    lastActive,
    activeWeek: !!lastActive && lastActive >= weekStart,
    thisWeek: done.filter((l) => s.lessons[l.id] >= weekStart).length,
    stepsDone: checklists.reduce((n, c) => n + c.done, 0),
    checklists,
  };
}

const state = {
  students: [],
  loadedAt: 0,
  sort: { key: "done", dir: -1 },
  filter: "all",
  query: "",
  lesson: null, // set by clicking a column in the completion chart
};
const cohort = () => state.students.filter((s) => !s.isMod);

const FILTERS = [
  { id: "all", t: "All", test: () => true },
  { id: "active", t: "Active this week", test: (s) => s.activeWeek },
  { id: "idle", t: "Inactive 2+ weeks", test: (s) => s.lastActive && daysAgo(s.lastActive) >= 14 },
  { id: "new", t: "Not started", test: (s) => !s.lastActive },
];
const SORTS = {
  name: (s) => s.name,
  done: (s) => s.done,
  java: (s) => s.tracks.java?.done ?? 0,
  frc: (s) => s.tracks.frc?.done ?? 0,
  now: (s) => (s.next ? ORDER.get(s.next.id) : ORDER.size),
  active: (s) => s.lastActive || 0,
};

function visibleStudents() {
  const f = FILTERS.find((x) => x.id === state.filter) || FILTERS[0];
  const q = state.query.trim().toLowerCase();
  const key = SORTS[state.sort.key];
  return state.students
    .filter((s) => f.test(s))
    .filter((s) => !q || s.name.includes(q))
    .filter((s) => !state.lesson || s.next?.id === state.lesson)
    .sort((a, b) => {
      const x = key(a), y = key(b);
      const c = typeof x === "string" ? x.localeCompare(y) : x - y;
      return c * state.sort.dir || a.name.localeCompare(b.name);
    });
}

/* ------------------------------------------------------------ database --- */
const db = CONFIG
  // Its own saved session, so signing in here never touches the student
  // site's sign-in or the progress saved in this browser.
  ? createClient(CONFIG.url, CONFIG.anonKey, { auth: { storageKey: "pe2551.moderator.auth" } })
  : null;
let user = null;

const SIGNIN_ERRORS = {
  invalid_credentials: "That username and password don't match.",
  over_request_rate_limit: "Too many tries. Wait a minute and try again.",
};
const missingSetup = (error) => error && (error.code === "PGRST202" || error.code === "42883");

async function allProgress() {
  // The API returns at most 1000 rows per request, so page through.
  const PAGE = 1000, out = [];
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await db.from("progress")
      .select("user_id, item_id, completed_at")
      .not("completed_at", "is", null)
      .order("user_id").order("item_id")
      .range(from, from + PAGE - 1);
    if (error) throw error;
    out.push(...data);
    if (data.length < PAGE) return out;
  }
}

async function load() {
  const owner = user;
  const [roster, rows] = await Promise.all([
    db.rpc("moderator_roster").then(({ data, error }) => { if (error) throw error; return data; }),
    allProgress(),
  ]);
  if (owner !== user) return;
  state.students = buildStudents(roster, rows);
  state.loadedAt = Date.now();
}

/* --------------------------------------------------------------- boot --- */
function renderBar() {
  barEnd.innerHTML = `
    ${themeButton()}
    ${user ? `
      <span class="mod-who">Signed in as <b>${esc(nameOf(user))}</b></span>
      <button class="btn btn--sm btn--ghost mod-signout" type="button" data-signout>Sign out</button>` : ""}`;
  barEnd.querySelector("[data-signout]")?.addEventListener("click", async (e) => {
    e.currentTarget.disabled = true;
    await db.auth.signOut({ scope: "local" });
  });
}
const nameOf = (u) => u?.user_metadata?.username || u?.email?.split("@")[0] || "";

function gate(html) {
  main.innerHTML = `<section class="dcard mod-gate">${html}</section>`;
}

async function boot() {
  renderBar();
  if (!db) {
    return gate(`<h1>Moderator</h1>
      <p>Accounts aren't switched on for this copy of the site, so there's no student progress to show.
      Set <code>SITE_SUPABASE_URL</code> and <code>SITE_SUPABASE_ANON_KEY</code> for the build, as the README describes.</p>`);
  }
  if (!user) return renderSignIn();

  gate(`<h1>Moderator</h1><p class="mod-wait" role="status">Checking your account…</p>`);
  const owner = user;
  const { data: isMod, error } = await db.rpc("is_moderator");
  if (owner !== user) return;
  if (missingSetup(error)) return renderSetup();
  if (error) return renderFailure(error);
  if (!isMod) return renderNotModerator();

  gate(`<h1>Team progress</h1><p class="mod-wait" role="status">Loading every student's progress…</p>`);
  try { await load(); } catch (err) { return missingSetup(err) ? renderSetup() : renderFailure(err); }
  route();
}

function renderSignIn() {
  gate(`
    <form class="mod-form" novalidate>
      <h1>Moderator sign-in</h1>
      <p>Sign in with a site account that has been made a moderator. Student accounts can't see this page's data.</p>
      <label>Username
        <input name="username" autocomplete="username" autocapitalize="none" spellcheck="false" maxlength="24" required>
      </label>
      <label>Password
        <input name="password" type="password" autocomplete="current-password" maxlength="72" required>
      </label>
      <p class="mod-error" role="alert"></p>
      <button class="btn btn--primary" type="submit">Sign in</button>
    </form>`);
  const form = main.querySelector("form");
  const err = form.querySelector(".mod-error");
  form.username.focus();
  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    if (!form.reportValidity()) return;
    const name = form.username.value.trim().toLowerCase();
    if (!USERNAME.test(name)) { err.textContent = "Usernames are 3 to 24 letters, numbers, - or _."; return; }
    const btn = form.querySelector("button");
    btn.disabled = true;
    err.textContent = "";
    const { error } = await db.auth.signInWithPassword({ email: `${name}@${EMAIL_DOMAIN}`, password: form.password.value });
    btn.disabled = false;
    if (error) err.textContent = SIGNIN_ERRORS[error.code] || "Couldn't sign in. Check your connection and try again.";
  });
}

function renderNotModerator() {
  const name = nameOf(user);
  gate(`
    <h1>Not a moderator</h1>
    <p><b>${esc(name)}</b> is a student account. Sign out and use a moderator account, or ask the project owner to add this one.</p>
    <details class="mod-how">
      <summary>How the project owner adds this account</summary>
      <p>In the Supabase dashboard, open the SQL editor and run:</p>
      <pre><code>insert into public.moderators (user_id)
select id from auth.users
where email = '${esc(name)}@${EMAIL_DOMAIN}';</code></pre>
      <p>Then reload this page.</p>
    </details>`);
}

function renderSetup() {
  gate(`
    <h1>Moderator setup needed</h1>
    <p>The database doesn't have the moderator tables yet. In the Supabase dashboard, open the SQL editor,
    paste <code>supabase/migrations/20261210000000_moderators.sql</code> from the repo, and run it. Then reload this page.</p>`);
}

function renderFailure(error) {
  console.warn("Moderator page:", error);
  gate(`
    <h1>Couldn't load progress</h1>
    <p>The database didn't answer. Check your connection, then try again.</p>
    <button class="btn btn--primary" type="button" data-retry>Try again</button>`);
  main.querySelector("[data-retry]").addEventListener("click", boot);
}

if (db) {
  db.auth.onAuthStateChange((event, session) => {
    const next = session?.user ?? null;
    if (event !== "INITIAL_SESSION" && next?.id === user?.id) return; // token refreshes
    state.students = [];
    state.loadedAt = 0;
    state.query = "";
    user = next;
    // supabase-js deadlocks if its own calls are awaited inside this callback.
    setTimeout(boot, 0);
  });
} else {
  boot();
}

/* -------------------------------------------------------------- route --- */
function route() {
  if (!user || !state.loadedAt) return;
  const m = /^#student=([a-z0-9_-]+)$/.exec(location.hash);
  if (m) renderStudent(m[1]); else renderTeam();
}
window.addEventListener("hashchange", () => {
  if (!state.loadedAt) return;
  route();
  window.scrollTo(0, 0);
  main.focus({ preventScroll: true });
});

async function refresh(btn) {
  btn.disabled = true;
  btn.classList.add("is-busy");
  try { await load(); route(); } catch (err) { renderFailure(err); }
}

/* --------------------------------------------------------------- team --- */
function renderTeam() {
  const all = cohort();
  const n = all.length;
  const active = all.filter((s) => s.activeWeek);
  const finishedWeek = all.reduce((t, s) => t + s.thisWeek, 0);
  const sorted = all.map((s) => s.done).sort((a, b) => a - b);
  const median = n ? (n % 2 ? sorted[(n - 1) / 2] : Math.round((sorted[n / 2 - 1] + sorted[n / 2]) / 2)) : 0;
  const avg = n ? Math.round(sorted.reduce((a, b) => a + b, 0) / n) : 0;
  const finished = (t) => t.done === t.total && t.exam.complete;
  const javaDone = all.filter((s) => finished(s.tracks.java)).length;
  const frcDone = all.filter((s) => finished(s.tracks.frc)).length;
  const joinedMonth = all.filter((s) => daysAgo(s.joined) < 30).length;
  const mods = state.students.length - n;

  main.innerHTML = `
    <header class="dash-head">
      <div>
        <h1>Team progress</h1>
        <p>${plural(n, "student")} with accounts. Updated ${fmtTime(state.loadedAt)}.</p>
      </div>
      <div class="dash-actions">
        <button class="btn btn--ghost" type="button" data-export>${svg(I.download)} Export CSV</button>
        <button class="btn btn--ghost" type="button" data-refresh>${svg(I.refresh)} Refresh</button>
      </div>
    </header>

    <section class="dcard stats" aria-label="Team summary">
      <div class="stat"><span class="stat-t">Students</span><span class="stat-n">${n}</span>
        <span class="stat-foot">${joinedMonth ? `${joinedMonth} joined in the last 30 days` : "None joined in the last 30 days"}</span></div>
      <div class="stat"><span class="stat-t">Active this week</span><span class="stat-n">${active.length}<small>/ ${n}</small></span>
        <span class="stat-foot">${plural(finishedWeek, "lesson")} finished in 7 days</span></div>
      <div class="stat"><span class="stat-t">Median progress</span><span class="stat-n">${median}<small>/ ${READY.length}</small></span>
        <span class="stat-foot">Average ${avg} lessons</span></div>
      <div class="stat"><span class="stat-t">Finished Phase 1</span><span class="stat-n">${javaDone}<small>/ ${n}</small></span>
        <span class="stat-foot">${frcDone} finished Phase 2</span></div>
    </section>

    ${routeCard(all)}

    <section class="dcard roster-card" aria-labelledby="roster-h">
      <div class="roster-tools">
        <h2 id="roster-h">Students</h2>
        <div class="seg" role="group" aria-label="Show students">
          ${FILTERS.map((f) => `<button type="button" data-filter="${f.id}" aria-pressed="${state.filter === f.id}">${f.t} <span data-count="${f.id}"></span></button>`).join("")}
        </div>
        <label class="mod-search">${svg(I.search)}
          <input type="search" placeholder="Search students" aria-label="Search students" value="${esc(state.query)}" data-search>
        </label>
      </div>
      <div class="roster-chip" data-lesson-chip></div>
      <table class="roster">
        <thead><tr>
          ${th("name", "Student")}${th("done", "Progress")}${th("java", "Phase 1")}${th("frc", "Phase 2")}${th("now", "Now on")}${th("active", "Last active")}
        </tr></thead>
        <tbody data-rows></tbody>
      </table>
      <p class="dempty roster-empty" data-empty hidden></p>
      ${mods ? `<p class="roster-note">Moderator accounts are listed but not counted in the team numbers.</p>` : ""}
    </section>`;

  renderRows();
  wireTeam();
}

function th(key, label) {
  const on = state.sort.key === key;
  const sort = on ? (state.sort.dir > 0 ? "ascending" : "descending") : "none";
  return `<th scope="col" class="c-${key}" aria-sort="${sort}"><button type="button" data-sort="${key}">${label}${svg(I.chevron, "sort-ic")}</button></th>`;
}

function renderRows() {
  const rows = visibleStudents();
  const body = main.querySelector("[data-rows]");
  body.innerHTML = rows.map((s) => {
    const nx = s.next;
    const phaseCell = (track) => {
      const t = s.tracks[track];
      const r = t.exam;
      return `<td class="c-${track} num">${t.pct}%${r.attempted ? `<small class="roster-score">Exam ${r.score}/${r.attempted}</small>` : ""}</td>`;
    };
    return `
      <tr data-href="#student=${s.name}">
        <td class="c-name"><a href="#student=${s.name}"><span class="who-t">${esc(s.name)}${s.isMod ? ` <span class="tag">Moderator</span>` : ""}</span></a></td>
        <td class="c-done"><span class="mini-bar" aria-hidden="true"><i style="width:${(s.done / READY.length) * 100}%"></i></span>
          <span class="num">${s.done}<small> of ${READY.length}</small></span></td>
        ${phaseCell("java")}${phaseCell("frc")}
        <td class="c-now">${nx?.isExam ? title(nx) : nx ? `<span class="now-u">${esc(nx.unitNum)}</span> ${title(nx)}` : `<span class="now-done">Course complete</span>`}</td>
        <td class="c-active${s.activeWeek ? " is-recent" : ""}">${ago(s.lastActive)}</td>
      </tr>`;
  }).join("");

  const empty = main.querySelector("[data-empty]");
  empty.hidden = rows.length > 0;
  if (!rows.length) {
    empty.innerHTML = state.students.length
      ? "<b>No students match.</b> Clear the search or pick another filter."
      : "<b>No accounts yet.</b> Students show up here after they create an account on the site.";
  }
  FILTERS.forEach((f) => {
    const el = main.querySelector(`[data-count="${f.id}"]`);
    if (el) el.textContent = state.students.filter(f.test).length;
  });
  const chip = main.querySelector("[data-lesson-chip]");
  const l = state.lesson && LESSON.get(state.lesson);
  chip.innerHTML = l
    ? `<button type="button" class="chip" data-clear-lesson>On ${esc(l.unitNum)} ${title(l)} ${svg(I.close)}<span class="sr-only">, show everyone</span></button>`
    : "";
}

function wireTeam() {
  main.querySelector("[data-refresh]").addEventListener("click", (e) => refresh(e.currentTarget));
  main.querySelector("[data-export]").addEventListener("click", exportCsv);
  main.querySelector("[data-search]").addEventListener("input", (e) => { state.query = e.target.value; renderRows(); });
  main.querySelectorAll("[data-filter]").forEach((b) => b.addEventListener("click", () => {
    state.filter = b.dataset.filter;
    main.querySelectorAll("[data-filter]").forEach((x) => x.setAttribute("aria-pressed", String(x === b)));
    renderRows();
  }));
  main.querySelector(".roster thead").addEventListener("click", (e) => {
    const b = e.target.closest("[data-sort]");
    if (!b) return;
    const key = b.dataset.sort;
    // Names read best A to Z; numbers and dates biggest or newest first.
    state.sort = state.sort.key === key ? { key, dir: -state.sort.dir } : { key, dir: key === "name" || key === "now" ? 1 : -1 };
    main.querySelector(".roster thead tr").innerHTML =
      th("name", "Student") + th("done", "Progress") + th("java", "Phase 1") + th("frc", "Phase 2") + th("now", "Now on") + th("active", "Last active");
    main.querySelector(`[data-sort="${key}"]`).focus();
    renderRows();
  });
  main.querySelector("[data-rows]").addEventListener("click", (e) => {
    if (e.target.closest("a")) return;
    const tr = e.target.closest("tr[data-href]");
    if (tr) location.hash = tr.dataset.href;
  });
  main.querySelector("[data-lesson-chip]").addEventListener("click", (e) => {
    if (e.target.closest("[data-clear-lesson]")) setLesson(null);
  });
  wireRoute();
}

/* --------------------------------------------- completion by lesson ---- */
// The page's one chart: how far the team has got, lesson by lesson, with a
// dot for each student under the lesson they're on now. Bars that fall away
// show where students stall.
function routeCard(all) {
  const n = all.length;
  const doneBy = new Map(READY.map((l) => [l.id, all.filter((s) => s.lessons[l.id]).length]));
  const onBy = new Map(READY.map((l) => [l.id, all.filter((s) => s.next?.id === l.id).length]));
  let drop = null;
  READY.forEach((l, i) => {
    if (!i) return;
    const d = doneBy.get(READY[i - 1].id) - doneBy.get(l.id);
    if (d > 0 && (!drop || d > drop.d)) drop = { l, d, before: doneBy.get(READY[i - 1].id), after: doneBy.get(l.id) };
  });
  const MAX_DOTS = 6;

  const col = (l) => {
    const done = doneBy.get(l.id), on = onBy.get(l.id);
    const dots = Array.from({ length: Math.min(on, MAX_DOTS) }, () => "<i></i>").join("");
    const label = `Unit ${l.unitNum}, ${plain(l.t)}: ${done} of ${n} finished, ${on} on it now`;
    return `<button type="button" class="rc-col${drop?.l.id === l.id ? " is-drop" : ""}" data-lesson="${l.id}"
      aria-pressed="${state.lesson === l.id}" aria-label="${esc(label)}" data-info="${esc(label)}">
      <span class="rc-well"><span class="rc-bar" style="--h:${n ? (done / n) * 100 : 0}%"></span></span>
      <span class="rc-dots${on > MAX_DOTS ? " is-more" : ""}">${dots}</span>
    </button>`;
  };
  const tracks = C.tracks.map((tr) => `
    <div class="rc-track">
      <div class="rc-units">
        ${tr.units.map((u) => {
          // allLessons() entries, which carry the unit number the labels need
          const ls = u.lessons.filter((l) => l.ready).map((l) => LESSON.get(l.id));
          return ls.length ? `<div class="rc-unit" style="--n:${ls.length}">
            <div class="rc-cols">${ls.map(col).join("")}</div>
            <span class="rc-unit-l">${esc(u.num)}</span>
          </div>` : "";
        }).join("")}
      </div>
      <span class="rc-track-l">${esc(tr.tag)}, ${TRACK_SHORT[tr.id] || esc(tr.label)}</span>
    </div>`).join("");

  const info = !n
    ? "No students yet. Lessons fill in as students finish them."
    : drop
      ? `Biggest drop is at ${drop.l.unitNum} ${plain(drop.l.t)}: ${drop.before} finished the lesson before it, ${drop.after} finished this one.`
      : "Every lesson has been finished by the same number of students so far.";

  return `
    <section class="dcard rc-card" aria-labelledby="rc-h">
      <div class="dcard-h">
        <h2 id="rc-h">Completion by lesson</h2>
        <span class="rc-key"><span><i class="k-bar"></i>Share of students who finished it</span><span><i class="k-dot"></i>Student on this lesson now</span></span>
      </div>
      <div class="rc-scroll"><div class="rc">${tracks}</div></div>
      <p class="rc-info" aria-live="polite" data-default="${esc(info)}">${esc(info)}</p>
      <p class="rc-hint">Select a lesson to list the students on it.</p>
    </section>`;
}

function setLesson(id) {
  state.lesson = id;
  main.querySelectorAll(".rc-col").forEach((c) => c.setAttribute("aria-pressed", String(c.dataset.lesson === id)));
  renderRows();
}

function wireRoute() {
  const card = main.querySelector(".rc-card");
  if (!card) return;
  const info = card.querySelector(".rc-info");
  const show = (el) => { info.textContent = el ? el.dataset.info : info.dataset.default; };
  card.addEventListener("pointerover", (e) => show(e.target.closest(".rc-col")));
  card.addEventListener("pointerleave", () => show(null));
  card.addEventListener("focusin", (e) => show(e.target.closest(".rc-col")));
  card.addEventListener("focusout", () => show(null));
  card.addEventListener("click", (e) => {
    const c = e.target.closest(".rc-col");
    if (!c) return;
    setLesson(state.lesson === c.dataset.lesson ? null : c.dataset.lesson);
    if (state.lesson) main.querySelector(".roster-card").scrollIntoView({ behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth", block: "start" });
  });
}

/* ----------------------------------------------------------------- csv --- */
function exportCsv() {
  const cell = (v) => {
    const s = v == null ? "" : String(v);
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const iso = (t) => (t ? new Date(t).toISOString() : "");
  const head = ["username", "moderator", "joined", "last_sign_in", "last_active", "lessons_done", "phase1_done", "phase2_done",
    "now_on", "checklist_steps_done",
    ...C.tracks.flatMap(({ id }) => [id + "_best_correct", id + "_graded", ...[1, 2, 3, 4, 5].map((i) => id + "_section_" + i)]),
    ...READY.map((l) => l.id)];
  const lines = state.students.map((s) => [
    s.name, s.isMod ? "yes" : "", iso(s.joined), iso(s.lastSignIn), iso(s.lastActive), s.done,
    s.tracks.java.done, s.tracks.frc.done, s.next ? plain(s.next.t) : "finished", s.stepsDone,
    ...C.tracks.flatMap(({ id }) => {
      const r = s.tracks[id].exam;
      return [r.attempted ? r.score : null, r.attempted, ...r.sections];
    }),
    ...READY.map((l) => iso(s.lessons[l.id])),
  ].map(cell).join(","));
  const blob = new Blob([[head.join(","), ...lines].join("\n")], { type: "text/csv" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = `team-progress-${new Date().toISOString().slice(0, 10)}.csv`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

/* ------------------------------------------------------------ student --- */
function renderStudent(name) {
  const s = state.students.find((x) => x.name === name);
  if (!s) {
    main.innerHTML = `
      <section class="dcard mod-gate">
        <h1>No student called ${esc(name)}</h1>
        <p>The account may have been deleted, or the link has a typo.</p>
        <a class="btn btn--primary" href="#">${svg(I.back)} All students</a>
      </section>`;
    return;
  }
  const list = visibleStudents();
  const i = list.findIndex((x) => x.id === s.id);
  const prev = i > 0 ? list[i - 1] : null;
  const next = i >= 0 && i < list.length - 1 ? list[i + 1] : null;
  const activeDays = new Set(Object.values(s.lessons).filter((t) => daysAgo(t) < HEAT_WEEKS * 7).map(sod)).size;

  main.innerHTML = `
    <nav class="st-nav" aria-label="Students">
      <a class="text-link st-back" href="#">${svg(I.back)} All students</a>
      <span class="st-step">
        ${prev ? `<a class="text-link" href="#student=${prev.name}" rel="prev">${svg(I.back)} ${esc(prev.name)}</a>` : ""}
        ${next ? `<a class="text-link" href="#student=${next.name}" rel="next">${esc(next.name)} ${svg(I.chevron)}</a>` : ""}
      </span>
    </nav>

    <header class="dash-head st-head">
      <div>
        <h1>${esc(s.name)}${s.isMod ? ` <span class="tag">Moderator</span>` : ""}</h1>
        <p>Joined ${fmtDate(s.joined)}. Last signed in ${s.lastSignIn ? agoInline(s.lastSignIn) : "never"}.
          ${s.lastActive ? `Last finished something ${agoInline(s.lastActive)}.` : "Hasn't finished anything yet."}</p>
      </div>
    </header>

    <section class="dcard stats" aria-label="${esc(s.name)} summary">
      <div class="stat"><span class="stat-t">Lessons finished</span><span class="stat-n">${s.done}<small>/ ${READY.length}</small></span>
        <span class="stat-foot">${s.thisWeek ? `${plural(s.thisWeek, "lesson")} this week` : "None this week"}</span></div>
      ${C.tracks.map((tr) => `
        <div class="stat"><span class="stat-t">${esc(tr.tag)}, ${TRACK_SHORT[tr.id]}</span><span class="stat-n">${s.tracks[tr.id].pct}%</span>
          <span class="stat-foot">${s.tracks[tr.id].done} of ${s.tracks[tr.id].total} lessons</span></div>`).join("")}
      <div class="stat"><span class="stat-t">Active days</span><span class="stat-n">${activeDays}</span>
        <span class="stat-foot">In the last ${HEAT_WEEKS} weeks</span></div>
    </section>

    <div class="st-grid">
      ${heatCard(s)}
      ${nowCard(s)}
      ${unitsCard(s)}
      <div class="st-side">
        ${recentCard(s)}
        ${checklistCard(s)}
      </div>
    </div>`;
}

function heatCard(s) {
  // Columns are weeks (Monday first), oldest on the left, ending this week.
  const today = sod(Date.now());
  const dow = (new Date(today).getDay() + 6) % 7;
  const first = new Date(today);
  first.setDate(first.getDate() - dow - (HEAT_WEEKS - 1) * 7);
  const start = first.getTime();
  const perDay = new Map();
  for (const t of Object.values(s.lessons)) {
    const d = sod(t);
    if (d >= start) perDay.set(d, (perDay.get(d) || 0) + 1);
  }
  const cells = [], months = [];
  let lastMonth = -1, total = 0;
  for (let w = 0; w < HEAT_WEEKS; w++) {
    const first = new Date(start + w * 7 * DAY);
    if (first.getMonth() !== lastMonth) {
      months.push(`<span style="grid-column:${w + 1}">${first.toLocaleDateString(undefined, { month: "short" })}</span>`);
      lastMonth = first.getMonth();
    }
    for (let d = 0; d < 7; d++) {
      // Day steps are added through Date, not 24-hour blocks, so DST weeks line up.
      const day = new Date(start); day.setDate(day.getDate() + w * 7 + d);
      const t = day.getTime();
      const n = perDay.get(t) || 0;
      total += n;
      const level = t > today ? "x" : Math.min(n, 3);
      cells.push(`<i class="l${level}" style="grid-column:${w + 1};grid-row:${d + 1}" title="${t > today ? "" : `${fmtDate(t)}: ${plural(n, "lesson")}`}"></i>`);
    }
  }
  return `
    <section class="dcard heat-card a-hm" aria-labelledby="hm-h">
      <div class="dcard-h"><h2 id="hm-h">Activity</h2><span class="dcard-meta">Last ${HEAT_WEEKS} weeks</span></div>
      <div class="heat" style="--weeks:${HEAT_WEEKS}" role="img" aria-label="${esc(`${plural(total, "lesson")} finished in the last ${HEAT_WEEKS} weeks`)}">
        <div class="heat-months">${months.join("")}</div>
        <div class="heat-days"><span>Mon</span><span></span><span>Wed</span><span></span><span>Fri</span><span></span><span></span></div>
        <div class="heat-grid">${cells.join("")}</div>
      </div>
      <div class="heat-foot">
        <span>${total ? `${plural(total, "lesson")} finished` : "No lessons finished in this window"}</span>
        <span class="heat-key" aria-hidden="true">Fewer <i class="l0"></i><i class="l1"></i><i class="l2"></i><i class="l3"></i> More</span>
      </div>
    </section>`;
}

function nowCard(s) {
  const l = s.next;
  const exams = C.tracks.map((tr) => {
    const t = s.tracks[tr.id];
    const left = t.total - t.done;
    const r = t.exam;
    const label = r.attempted ? `${r.score}/${r.attempted} correct` : left ? `${plural(left, "lesson")} to go` : "Ready";
    const detail = r.sections.map((n, i) =>
      `<span aria-label="Section ${i + 1}, ${n === null ? "incomplete" : n + " of 5"}">${n === null ? "—" : n + "/5"}</span>`
    ).join("");
    return `<li>
      <span>${esc(tr.tag)} exam</span><b>${label}</b>
      ${r.attempted ? `<div class="mod-sections" title="Best scores by section, 1 to 5">${detail}</div>` : ""}
    </li>`;
  }).join("");
  if (!l || l.isExam) {
    return `
      <section class="dcard now-card a-nx" aria-labelledby="nx-h">
        <div class="dcard-h"><h2 id="nx-h">Now on</h2></div>
        <p class="now-t">${l ? `<a href="${url(l.href)}" target="_blank" rel="noopener noreferrer">${title(l)}</a>` : "Course complete"}</p>
        <ul class="now-exams">${exams}</ul>
      <p class="now-note">Best scores for sections 1–5. A dash means the section is unfinished.</p>
      </section>`;
  }
  const unit = C.tracks.flatMap((t) => t.units).find((u) => u.id === l.unitId);
  const ls = unit.lessons.filter((x) => x.ready);
  const at = ls.findIndex((x) => x.id === l.id);
  return `
    <section class="dcard now-card a-nx" aria-labelledby="nx-h">
      <div class="dcard-h"><h2 id="nx-h">Now on</h2></div>
      <p class="now-t"><a href="${url(l.href)}" target="_blank" rel="noopener">${title(l)}</a></p>
      <p class="up-meta">Unit ${esc(unit.num)}, ${esc(plain(unit.title))}</p>
      <div class="up-steps-h"><span>Lesson ${at + 1} of ${ls.length} in this unit</span></div>
      <ol class="steps" aria-hidden="true">${ls.map((x) => `<li class="${s.lessons[x.id] ? "is-done" : x.id === l.id ? "is-now" : ""}"></li>`).join("")}</ol>
      <ul class="now-exams">${exams}</ul>
      <p class="now-note">Best scores for sections 1–5. A dash means the section is unfinished.</p>

    </section>`;
}

function unitsCard(s) {
  const rows = C.tracks.map((tr) => `
    <h3 class="un-track">${esc(tr.tag)}, ${esc(plain(tr.label))}</h3>
    <ul class="dlist un-list">
      ${tr.units.map((u) => {
        const ls = u.lessons.filter((l) => l.ready);
        const done = ls.filter((l) => s.lessons[l.id]);
        const complete = ls.length && done.length === ls.length;
        const current = s.next && s.next.unitId === u.id;
        const finishedAt = complete ? Math.max(...done.map((l) => s.lessons[l.id])) : 0;
        return `<li>
          <details class="un"${current ? " open" : ""}>
            <summary class="drow">
              <span class="drow-ic${complete ? " is-done" : current ? " is-current" : ""}">${complete ? svg(I.check) : esc(u.num)}</span>
              <span class="drow-tx"><span class="drow-t">${esc(plain(u.title))}</span>
                <span class="drow-s">${complete ? `Finished ${fmtDate(finishedAt)}` : `${done.length} of ${plural(ls.length, "lesson")}`}</span></span>
              <ol class="steps un-steps" aria-hidden="true">${ls.map((l) => `<li class="${s.lessons[l.id] ? "is-done" : s.next?.id === l.id ? "is-now" : ""}"></li>`).join("")}</ol>
              ${svg(I.chevron, "un-chev")}
            </summary>
            <ol class="un-lessons">
              ${ls.map((l) => {
                const at = s.lessons[l.id];
                return `<li class="${at ? "is-done" : s.next?.id === l.id ? "is-now" : ""}">
                  <span class="ul-dot" aria-hidden="true">${at ? svg(I.check) : ""}</span>
                  <a href="${url(l.href)}" target="_blank" rel="noopener">${title(l)}</a>
                  <span class="ul-when">${at ? `${fmtDate(at)}, ${fmtTime(at)}` : s.next?.id === l.id ? "Now on" : "Not yet"}</span>
                </li>`;
              }).join("")}
            </ol>
          </details>
        </li>`;
      }).join("")}
    </ul>`).join("");
  return `
    <section class="dcard units-card a-un" aria-labelledby="un-h">
      <div class="dcard-h"><h2 id="un-h">Units</h2><span class="dcard-meta">Open a unit for dates</span></div>
      ${rows}
    </section>`;
}

function recentCard(s) {
  const items = Object.entries(s.lessons)
    .map(([id, at]) => ({ l: LESSON.get(id), at }))
    .filter((x) => x.l)
    .sort((a, b) => b.at - a.at)
    .slice(0, 8);
  return `
    <section class="dcard" aria-labelledby="rc2-h">
      <div class="dcard-h"><h2 id="rc2-h">Recently finished</h2></div>
      ${items.length ? `<ul class="dlist">${items.map(({ l, at }) => `
        <li><div class="drow">
          <span class="drow-ic">${esc(l.unitNum)}</span>
          <span class="drow-tx"><span class="drow-t">${title(l)}</span><span class="drow-s">${esc(plain(l.unitTitle))}</span></span>
          <span class="drow-when" title="${esc(`${fmtDate(at)}, ${fmtTime(at)}`)}">${ago(at)}</span>
        </div></li>`).join("")}</ul>`
        : `<p class="dempty"><b>Nothing finished yet.</b> Lessons appear here as ${esc(s.name)} marks them complete.</p>`}
    </section>`;
}

function checklistCard(s) {
  return `
    <section class="dcard" aria-labelledby="ck-h">
      <div class="dcard-h"><h2 id="ck-h">Robot checklists</h2><span class="dcard-meta">${s.stepsDone} of ${STEP_TOTAL} steps</span></div>
      <ul class="dlist">${s.checklists.map((c) => {
        const l = LESSON.get(c.lesson);
        return `<li class="ck-row">
          <div class="ck-head"><span class="drow-t">${esc(c.t)}</span><span class="ck-n">${c.done} of ${c.steps}</span></div>
          <ol class="steps" aria-hidden="true">${Array.from({ length: c.steps }, (_, i) => `<li class="${c.ticked.has(i) ? "is-done" : ""}"></li>`).join("")}</ol>
          <span class="drow-s">${l ? `In ${title(l)}` : ""}</span>
        </li>`;
      }).join("")}</ul>
    </section>`;
}
