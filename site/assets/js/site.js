/* ============================================================================
   site.js · builds shared chrome, mobile drawer, reading-progress bar,
   prev-next, lesson search, and the shared lesson and checklist progress store.
   Pages only need: <body data-page="home|dashboard|rewards|syllabus|lesson|exam|reference"
   data-lesson="id"> and a <main id="main"> with their content.

   Two shells: the home page gets the marketing header + footer; every other
   page is wrapped in the portal (floating sidebar, top bar, white panel).
   ============================================================================ */
(function () {
  "use strict";
  const C = window.COURSE;
  const BASE = (window.SITE_BASE || "").replace(/\/$/, ""); // optional sub-path support
  const url = (p) => BASE + p;

  /* ---------------------------------------------------- icon library ---- */
  const I = {
    menu: 'M4 7h16M4 12h16M4 17h16',
    check: 'M20 6 9 17l-5-5',
    chevron: 'M9 6l6 6-6 6',
    lock: 'M7 11V8a5 5 0 0 1 10 0v3M6 11h12v9H6z',
    book: 'M4 5a2 2 0 0 1 2-2h12v16H6a2 2 0 0 0-2 2zM18 3v16',
    map: 'M9 4 4 6v14l5-2 6 2 5-2V4l-5 2-6-2z M9 4v14 M15 6v14',
    clock: 'M12 8v4l3 2 M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18z',
    signal: 'M3 20h2v-4H3zM9 20h2V10H9zM15 20h2V4h-2z',
    spark: 'M12 3v4M12 17v4M3 12h4M17 12h4M6 6l2.5 2.5M15.5 15.5 18 18M18 6l-2.5 2.5M8.5 15.5 6 18',
    cards: 'M9 6h10a1 1 0 0 1 1 1v13a1 1 0 0 1-1 1H9a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1z M5 17 3 5a1 1 0 0 1 .8-1.2L14 2 M12 13.5l2-2.5 2 2.5-2 2.5z',
    credit: 'M12 2.5a9.5 9.5 0 1 0 0 19 9.5 9.5 0 1 0 0-19 M12 7.5l3.5 4.5-3.5 4.5L8.5 12z',
    dash: 'M4 4h6v7H4z M14 4h6v4h-6z M14 12h6v8h-6z M4 15h6v5H4z',
    home: 'M3 11l9-7 9 7 M5 10v10h14V10 M10 20v-6h4v6',
    search: 'M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14z M20 20l-4-4',
    arrow: 'M7 17 17 7 M8 7h9v9',
    play: 'M8 5l11 7-11 7z',
    exam: 'M9 11l3 3 8-8 M20 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11',
    code: 'M8 7l-5 5 5 5 M16 7l5 5-5 5',
    chip: 'M7 7h10v10H7z M10 3v4 M14 3v4 M10 17v4 M14 17v4 M3 10h4 M3 14h4 M17 10h4 M17 14h4',
    glossary: 'M2 5h7a3 3 0 0 1 3 3v12a2 2 0 0 0-2-2H2z M22 5h-7a3 3 0 0 0-3 3v12a2 2 0 0 1 2-2h8z',
    link: 'M14 4h6v6 M10 14 20 4 M19 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1h5',
    sun: 'M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8z M12 2v2 M12 20v2 M4.9 4.9l1.4 1.4 M17.7 17.7l1.4 1.4 M2 12h2 M20 12h2 M4.9 19.1l1.4-1.4 M17.7 6.3l1.4-1.4',
    bolt: 'M13 2 4 14h7l-1 8 9-12h-7z',
    sound: 'M4 9v6h4l5 4V5L8 9z M16.5 8.5a5 5 0 0 1 0 7 M19 6a9 9 0 0 1 0 12',
    mute: 'M4 9v6h4l5 4V5L8 9z M17 9.5l5 5 M22 9.5l-5 5',
    moon: 'M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z',
  };
  function svg(d, cls) {
    return `<svg class="${cls || ''}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${
      d.split('M').filter(Boolean).map((seg) => `<path d="M${seg.trim()}"/>`).join('')
    }</svg>`;
  }
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  // Manifest titles are authored as plain text ("Variables & Data Types"), but
  // a few may already carry entities, so decode once before escaping.
  const plain = (s) => { const t = document.createElement("textarea"); t.innerHTML = s; return t.value; };

  /* ---------------------------------------------------- theme ---------- */
  // Each page's <head> sets data-theme before first paint (saved choice, else
  // the OS setting). This only handles the toggle and live OS changes.
  const THEME_KEY = "pe-theme";
  const Theme = {
    saved() { try { return localStorage.getItem(THEME_KEY); } catch { return null; } },
    apply(t) {
      document.documentElement.dataset.theme = t;
      document.querySelectorAll(".theme-toggle").forEach((b) => {
        b.setAttribute("aria-pressed", String(t === "dark"));
        b.title = t === "dark" ? "Switch to light mode" : "Switch to dark mode";
      });
    },
    toggle() {
      const next = document.documentElement.dataset.theme === "dark" ? "light" : "dark";
      try { localStorage.setItem(THEME_KEY, next); } catch {}
      Theme.apply(next);
    },
  };
  const themeButton = (cls) =>
    `<button class="tb-icon theme-toggle ${cls || ''}" type="button" aria-label="Dark mode" aria-pressed="false">${svg(I.moon, 'ic-moon')}${svg(I.sun, 'ic-sun')}</button>`;
  // Pages without feel.js, such as the moderator view, make no sound to mute.
  const soundButton = (cls, label = "") => window.PEfeel
    ? `<button class="sound-toggle ${cls}" type="button"${label ? "" : ' aria-label="Sound"'} aria-pressed="true">${svg(I.sound, 'ic-on')}${svg(I.mute, 'ic-off')}${label && `<span>${label}</span>`}</button>` : "";
  document.addEventListener("click", (e) => { if (e.target.closest(".theme-toggle")) Theme.toggle(); });
  matchMedia("(prefers-color-scheme: dark)").addEventListener("change", (e) => {
    if (!Theme.saved()) Theme.apply(e.matches ? "dark" : "light");
  });

  /* ---------------------------------------------------- sidebar collapse - */
  // Desktop only: the menu button folds the sidebar away and the panel takes
  // the width. Below the drawer breakpoint the same button opens the drawer.
  const SIDEBAR_KEY = "pe-sidebar";
  const wideMQ = matchMedia("(min-width: 1025px)");
  const sidebarCollapsed = () => document.documentElement.dataset.sidebar === "collapsed";
  function setCollapsed(c) {
    document.documentElement.dataset.sidebar = c ? "collapsed" : "open";
    try { localStorage.setItem(SIDEBAR_KEY, c ? "collapsed" : "open"); } catch {}
    syncMenuToggle();
  }
  function syncMenuToggle() {
    const b = document.querySelector(".topbar .menu-toggle");
    if (!b) return;
    const open = wideMQ.matches ? !sidebarCollapsed() : document.body.classList.contains("nav-open");
    b.setAttribute("aria-expanded", String(open));
    b.setAttribute("aria-label", open ? "Hide course menu" : "Show course menu");
    b.title = b.getAttribute("aria-label");
  }
  wideMQ.addEventListener("change", () => {
    if (document.body.classList.contains("nav-open")) setDrawer(false);
    else syncMenuToggle();
  });

  /* ---------------------------------------------------- progress store -- */
  // The storage keys and their shapes ({lessonId: completedAt}, and a list of
  // ticked step indexes per checklist) are a contract with every student's
  // browser. Changing either wipes their progress.
  //
  // localStorage is the source of truth for the page whether or not the
  // student is signed in, so progress is instant and works offline. When the
  // build has accounts, account.js mirrors it to the student's account.
  const KEY = C.meta.storageKey;
  const CHECKLIST = "pe2551.checklist.";
  const readJSON = (key, fallback) => {
    try { return JSON.parse(localStorage.getItem(key)) ?? fallback; } catch { return fallback; }
  };
  const writeJSON = (key, value) => { try { localStorage.setItem(key, JSON.stringify(value)); } catch {} };
  const lessons = () => readJSON(KEY, {});
  const steps = (key) => { const s = readJSON(CHECKLIST + key, []); return Array.isArray(s) ? s : []; };
  const checklistKeys = () => {
    try { return Object.keys(localStorage).filter((k) => k.startsWith(CHECKLIST)).map((k) => k.slice(CHECKLIST.length)); }
    catch { return []; }
  };
  // Account sync names each item: a lesson ID, or "check:<checklist key>:<step>".
  const STEP_ITEM = /^check:(.+):(\d+)$/;

  const Progress = {
    all() { return { ...lessons() }; },
    isDone(id) { return !!lessons()[id]; },
    set(id, done) {
      const o = lessons();
      // The completion itself is proof of credit until the student unticks
      // it. Only then do we need a separate permanent record.
      if (!done && o[id] && C.find(id)?.ready && !this.checklistDone(creditKey(id), 0)) {
        this.setChecklistStep(creditKey(id), 0, true);
      }
      if (done) o[id] = Date.now(); else delete o[id];
      writeJSON(KEY, o);
      this._emit({ id, completedAt: done ? o[id] : null });
    },
    toggle(id) { this.set(id, !this.isDone(id)); return this.isDone(id); },
    checklistDone(key, step) { return steps(key).includes(step); },
    setChecklistStep(key, step, done) {
      const s = steps(key).filter((n) => n !== step);
      if (done) s.push(step);
      writeJSON(CHECKLIST + key, s);
      this._emit({ id: `check:${key}:${step}`, completedAt: done ? Date.now() : null });
    },
    exam(track) { return C.examResult(track, steps); },
    nextActivity(done = lessons()) {
      return C.nextActivity(done, (track) => this.exam(track).complete);
    },
    // Days in a row with a finished lesson. Today still counts as open, so a
    // streak only ends once a whole day has passed without one.
    streak() {
      const days = new Set(Object.values(lessons()).map((at) => new Date(at).toDateString()));
      const day = new Date();
      if (!days.has(day.toDateString())) day.setDate(day.getDate() - 1);
      let n = 0;
      while (days.has(day.toDateString())) { n++; day.setDate(day.getDate() - 1); }
      return n;
    },
    doneCount() { const o = lessons(); return C.allLessons().filter((l) => o[l.id]).length; },
    total() { return C.allLessons().length; },
    pct() { return Math.round((this.doneCount() / Math.max(1, this.total())) * 100); },

    // Everything completed in this browser as {item: completedAt}. Checklists
    // never recorded when a step was ticked, so their steps report 0.
    items() {
      const out = {};
      const o = lessons();
      C.allLessons().forEach((l) => { if (o[l.id]) out[l.id] = Number(o[l.id]) || 0; });
      checklistKeys().forEach((key) => steps(key).forEach((n) => {
        if (Number.isInteger(n) && n >= 0 && n < 100) out[`check:${key}:${n}`] = 0;
      }));
      return out;
    },
    // Overwrite everything with `items` (the shape items() returns). Used when
    // the student's account holds the newer copy, and to clear on sign-out.
    replaceItems(items) {
      const ls = {}, lists = Object.create(null);
      for (const [id, at] of Object.entries(items)) {
        const m = STEP_ITEM.exec(id);
        if (m) (lists[m[1]] ||= []).push(Number(m[2]));
        else ls[id] = at || Date.now();
      }
      // Signing out clears the browser for the next student, reviews included.
      if (!Object.keys(items).length) try { localStorage.removeItem("pe-review"); } catch {}
      writeJSON(KEY, ls);
      checklistKeys().forEach((key) => { if (!lists[key]) try { localStorage.removeItem(CHECKLIST + key); } catch {} });
      Object.entries(lists).forEach(([key, s]) => writeJSON(CHECKLIST + key, s));
      this._emit();
    },

    _subs: [],
    onChange(fn) { this._subs.push(fn); },
    // `change` is passed only for an edit the student made on this page, so
    // account sync knows what to upload. Renderers can ignore it.
    _emit(change) { this._subs.forEach((fn) => fn(change)); },
  };
  window.Progress = Progress;
  // Another tab, or account sync in another tab, changed progress.
  window.addEventListener("storage", ({ key }) => {
    if (key === null || key === KEY || key?.startsWith(CHECKLIST)) Progress._emit();
  });

  // Opening a pack draws one of its four cards. The draw is saved as a
  // permanent checklist tick holding the card number, on students' devices and
  // accounts, so never renumber the cards or change a price.
  const packs = [
    { id: 0, name: "Powertrain", cost: 10 },
    { id: 1, name: "Drive Base", cost: 10 },
    { id: 2, name: "Control Core", cost: 20 },
    { id: 3, name: "Sensor Suite", cost: 30 },
    { id: 4, name: "Heavy Lift", cost: 40 },
    { id: 5, name: "Game Piece", cost: 50 },
  ];
  // Two Commons, an Uncommon and a Rare, in card order. A draw never repeats a
  // card: four of each pack cost exactly what all 64 lessons pay, so a
  // duplicate would put the full collection out of reach.
  const drawWeights = [35, 35, 20, 10];
  const PULLS = "pack-cards";
  const milestones = [3, 6, 12, 20, 30, 40, 50, 64];
  const creditKey = (id) => "credited." + id;
  const perLesson = 10;
  const Rewards = {
    packs, milestones, perLesson,
    savedCards() { return new Set(steps("saved-cards")); },
    setSaved(id, saved) { Progress.setChecklistStep("saved-cards", id, saved); },
    hasEarned(id) { return Progress.isDone(id) || Progress.checklistDone(creditKey(id), 0); },
    snapshot() {
      const done = lessons();
      const keys = new Set(checklistKeys());
      const ready = C.readyList();
      const remaining = ready.filter(({ id }) => !done[id] &&
        !(keys.has(creditKey(id)) && Progress.checklistDone(creditKey(id), 0)));
      const count = ready.length - remaining.length;
      const earned = count * perLesson;
      let balance = earned;
      const drawn = new Set();
      // Two offline devices can spend the same credits. Reconcile in card
      // order on both devices and reserve the later card until it is funded.
      const pending = new Set();
      for (const id of steps(PULLS).sort((a, b) => a - b)) {
        const pack = packs[Math.floor(id / 4)];
        if (!pack) continue;
        if (balance >= pack.cost) {
          balance -= pack.cost;
          drawn.add(id);
        } else pending.add(id);
      }
      const cards = drawn.size + milestones.filter((n) => count >= n).length;
      return { count, earned, balance, drawn, pending, cards, next: remaining[0] };
    },
    // Percent chance of each card the pack can still give, by card number.
    odds(packId, { drawn, pending } = this.snapshot()) {
      const left = drawWeights.map((weight, i) => [packId * 4 + i, weight])
        .filter(([id]) => !drawn.has(id) && !pending.has(id));
      const total = left.reduce((sum, [, weight]) => sum + weight, 0);
      return new Map(left.map(([id, weight]) => [id, 100 * weight / total]));
    },
    // The cheapest pack the student can pay for that still has a card to give.
    affordable(state = this.snapshot()) {
      if (state.pending.size) return null;
      return packs.find((p) => p.cost <= state.balance && this.odds(p.id, state).size) || null;
    },
    // Returns the drawn card's number, or null if nothing was opened.
    open(packId) {
      const pack = packs.find((p) => p.id === packId);
      const state = this.snapshot();
      if (!pack || state.pending.size || state.balance < pack.cost) return null;
      const odds = [...this.odds(packId, state)];
      if (!odds.length) return null;
      let roll = Math.random() * 100;
      const [id] = odds.find(([, chance]) => (roll -= chance) < 0) || odds.at(-1);
      Progress.setChecklistStep(PULLS, id, true);
      return this.snapshot().drawn.has(id) ? id : null;
    },
  };
  window.PErewards = Rewards;

  // Builds without Supabase settings stay guest-only and never load account.js.
  const ACCOUNTS = window.SITE_SUPABASE || null;
  const accountSlot = (cls) => ACCOUNTS ? `<span class="account ${cls}" data-account></span>` : "";

  // First ready lesson the student hasn't finished, or null when they're done.
  const nextLesson = (progress = Progress.all()) => C.readyList().find((l) => !progress[l.id]) || null;
  window.PEnext = nextLesson;

  // Rank shown in the top bar, tied to curriculum milestones rather than an
  // arbitrary percentage so it means something on the team.
  function rankTitle(progress, doneCount) {
    const done = (trackId) => C.allLessons().filter((l) => l.trackId === trackId && l.ready).every((l) => progress[l.id]);
    if (!doneCount) return "New recruit";
    if (done("java") && done("frc")) return "Lead programmer";
    if (done("java")) return "Robot programmer";
    return "Java rookie";
  }

  // Path of the page we're on, normalised to match manifest hrefs.
  const herePath = () => {
    let p = location.pathname;
    if (BASE && p.startsWith(BASE)) p = p.slice(BASE.length) || "/";
    return p.replace(/\.html$/, "").replace(/\/index$/, "/");
  };
  const samePath = (href) => href.replace(/\.html$/, "") === herePath();

  /* ---------------------------------------------------- HOME HEADER ----- */
  function buildHeader(page) {
    const h = document.createElement("header");
    h.className = "site-header";
    const next = Progress.doneCount() ? Progress.nextActivity() : null;
    const cta = next
      ? `<a class="lp-btn lp-btn--sm lp-btn--primary" data-home-cta href="${url(next.href)}">Continue</a>`
      : `<a class="lp-btn lp-btn--sm lp-btn--primary" data-home-cta href="${url('/lessons/java/what-is-programming.html')}">Start learning</a>`;
    h.innerHTML = `
      <div class="site-header-inner">
        <a class="brand-lockup" href="${url('/')}" aria-label="Home, Penguin Empire 2551 Code Academy">
          <img src="${url('/assets/img/logo-2551.png')}" alt="" width="32" height="32">
          <span class="brand-name">Penguin <b>Empire</b></span>
          <span class="brand-sub">Code Academy</span>
        </a>
        <nav class="header-nav" id="site-nav" aria-label="Main">
          <a href="${url('/')}" data-nav="home">Home</a>
          <a href="${url('/dashboard.html')}" data-nav="dashboard">Dashboard</a>
          <a href="${url('/syllabus.html')}" data-nav="syllabus">Curriculum</a>
        </nav>
        <div class="header-actions">
          ${themeButton()}
          ${accountSlot("account--header")}
          ${cta}
          <button class="hdr-menu" type="button" aria-label="Menu" aria-expanded="false" aria-controls="site-nav">${svg(I.menu)}</button>
        </div>
      </div>`;
    const active = h.querySelector(`[data-nav="${page}"]`);
    active?.classList.add("is-active");
    active?.setAttribute("aria-current", "page");

    // Phone-width menu: the links drop down under the bar.
    const menu = h.querySelector(".hdr-menu");
    const setMenu = (open) => {
      h.classList.toggle("is-open", open);
      menu.setAttribute("aria-expanded", String(open));
    };
    menu.addEventListener("click", () => setMenu(!h.classList.contains("is-open")));
    h.querySelector(".header-nav").addEventListener("click", (e) => { if (e.target.closest("a")) setMenu(false); });
    document.addEventListener("click", (e) => { if (!h.contains(e.target)) setMenu(false); });
    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape" && h.classList.contains("is-open")) { setMenu(false); menu.focus(); }
    });
    return h;
  }

  /* ---------------------------------------------------- SIDEBAR --------- */
  function buildSidebar(currentId, page) {
    const aside = document.createElement("aside");
    aside.className = "sidebar";
    aside.id = "course-nav";
    aside.setAttribute("aria-label", "Course navigation");

    // Off a lesson page, open the unit the student is working through.
    const progress = Progress.all();
    const focusId = currentId || (page === "dashboard" ? Progress.nextActivity(progress)?.id : null);

    const menu = [
      { t: "Dashboard", href: "/dashboard.html", ic: I.dash, on: page === "dashboard" },
      { t: "Curriculum", href: "/syllabus.html", ic: I.map, on: page === "syllabus" },
      { t: "Quick review", href: "/play.html", ic: I.bolt, on: page === "play" },
      { t: "Rewards", href: "/rewards.html", ic: I.cards, on: page === "rewards",
        extra: '<span class="sb-dot" data-pack-ready hidden><span class="visually-hidden">You can open a pack</span></span>' },
    ];
    const refIcons = { "ref-java": I.code, "ref-wpilib": I.chip, "ref-glossary": I.glossary, "ref-docs": I.link };

    let html = `
      <a class="sb-brand" href="${url('/')}" aria-label="Penguin Empire 2551 — back to the home page">
        <img src="${url('/assets/img/logo-2551.png')}" alt="" width="42" height="42">
        <span class="sb-brand-name">Penguin <b>Empire</b><span class="sb-brand-sub">2551 · Code Academy</span></span>
      </a>
      <button type="button" class="sb-close" aria-label="Close course menu">${svg("M6 6l12 12M18 6 6 18")}</button>
      <div class="sb-scroll">
        <div class="sb-label">Menu</div>
        <nav class="sb-nav">
          ${menu.map((m) => `<a class="sb-link${m.on ? " is-active" : ""}" href="${url(m.href)}"${m.on ? ' aria-current="page"' : ""}>${svg(m.ic)}<span>${m.t}</span>${m.extra || ""}</a>`).join("")}
          ${soundButton("sb-link sb-sound", "Sound")}
        </nav>`;

    C.tracks.forEach((tr) => {
      html += `<div class="nav-track"><div class="nav-track-title">${tr.tag} · ${tr.id === "java" ? "Java & OOP" : "FRC Robot"}<span class="rule"></span></div>`;
      tr.units.forEach((u) => {
        const hasCurrent = u.lessons.some((l) => l.id === focusId);
        html += `<div class="nav-unit${hasCurrent ? " has-current" : ""}" data-unit="${u.id}">
          <button class="nav-unit-btn" type="button" aria-expanded="${hasCurrent}" aria-controls="lessons-${u.id}">
            <span class="nav-unit-num">${u.num}</span>
            <span class="nav-unit-name">${u.title}</span>
            <span class="nav-unit-meta" data-unit-meta></span>
            ${svg(I.chevron, "chev")}
          </button>
          <ul class="nav-lessons" id="lessons-${u.id}">`;
        u.lessons.forEach((l) => {
          const done = progress[l.id];
          const cur = l.id === currentId;
          const cls = [l.ready ? "" : "is-locked", done ? "is-done" : "", cur ? "is-current" : ""].join(" ").trim();
          const href = l.ready ? url(l.href) : null;
          const tail = l.ready
            ? `<span class="nav-check">${svg(I.check)}</span>`
            : svg(I.lock, "nav-lock");
          html += href
            ? `<li><a href="${href}" class="${cls}" data-lesson-link="${l.id}"${cur ? ' aria-current="page"' : ""}><span class="nav-lesson-t">${l.t}</span>${tail}</a></li>`
            : `<li><a class="${cls}" aria-disabled="true" title="Locked"><span class="nav-lesson-t">${l.t}</span>${tail}</a></li>`;
        });
        html += `</ul></div>`;
      });
      // The phase exam closes out the track, outside the lesson count.
      const ex = C.examFor(tr.id);
      if (ex && ex.ready) {
        const on = samePath(ex.href);
        html += `<div class="nav-unit"><ul class="nav-lessons" style="margin-left:12px;border-left:0">
          <li><a class="nav-exam${on ? " is-current" : ""}" href="${url(ex.href)}"${on ? ' aria-current="page"' : ""}>${svg(I.exam)}<span class="nav-lesson-t">${tr.tag} exam</span><span class="nav-exam-score" data-nav-exam="${tr.id}"></span></a></li></ul></div>`;
      }
      html += `</div>`;
    });

    const refs = C.readyResources();
    if (refs.length) {
      html += `<div class="sb-label">Library</div><nav class="sb-nav">`;
      refs.forEach((r) => {
        const on = samePath(r.href);
        html += `<a class="sb-link${on ? " is-active" : ""}" href="${url(r.href)}"${on ? ' aria-current="page"' : ""}>${svg(refIcons[r.id] || I.book)}<span>${r.t.replace(" Cheat-Sheet", " cheat-sheet")}</span></a>`;
      });
      html += `</nav>`;
    }
    html += `</div>`;

    html += `
      <div class="sb-card">
        <div class="sb-card-top"><span class="sb-card-k">Your progress</span></div>
        <div class="sb-card-pct"><span data-prog-text>0%</span><small data-sb-count></small></div>
        <div class="progress-track"><div class="progress-fill" data-prog-fill></div></div>
      </div>`;

    aside.innerHTML = html;
    aside.querySelector(".sb-close").addEventListener("click", () => setDrawer(false));
    aside.querySelectorAll(".nav-unit-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        btn.setAttribute("aria-expanded", String(btn.getAttribute("aria-expanded") !== "true"));
      });
    });
    return aside;
  }

  // Unit counts, completion ticks and the progress card all follow Progress.
  function refreshSidebar(progress, doneCount) {
    const side = document.getElementById("course-nav");
    if (!side) return;
    C.tracks.forEach((tr) => tr.units.forEach((u) => {
      const el = side.querySelector(`[data-unit="${u.id}"]`);
      if (!el) return;
      const ready = u.lessons.filter((l) => l.ready);
      const n = ready.filter((l) => progress[l.id]).length;
      el.querySelector("[data-unit-meta]").textContent = `${n}/${u.lessons.length}`;
      el.classList.toggle("is-complete", ready.length > 0 && n === ready.length);
    }));

    side.querySelector("[data-sb-count]").textContent = `${doneCount} of ${Progress.total()}`;
  }

  /* ---------------------------------------------------- TOP BAR --------- */
  function buildTopbar() {
    const bar = document.createElement("header");
    bar.className = "topbar";
    const isMac = /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent);
    bar.innerHTML = `
      <button class="menu-toggle" type="button" aria-label="Open course menu" aria-controls="course-nav" aria-expanded="false">${svg(I.menu)}</button>
      <div class="tb-search" role="search">
        <label class="tb-search-field">
          ${svg(I.search)}
          <span class="visually-hidden">Search lessons</span>
          <input type="search" placeholder="Search lessons" autocomplete="off" spellcheck="false"
                 role="combobox" aria-expanded="false" aria-controls="tb-results" aria-autocomplete="list">
          <kbd class="tb-kbd">${isMac ? "⌘" : "Ctrl"} K</kbd>
        </label>
        <div class="tb-results" id="tb-results" role="listbox" aria-label="Search results"></div>
      </div>
      <span class="tb-spacer"></span>
      <a class="tb-credits" href="${url('/rewards.html')}" title="Card shop and collection">
        ${svg(I.credit, 'credit-icon')}<span data-balance></span><span class="tb-credits-label">credits</span>
      </a>
      ${soundButton("tb-icon tb-sound")}
      ${themeButton()}
      <a class="tb-icon tb-icon--home" href="${url('/')}" aria-label="Back to the home page" title="Home">${svg(I.home)}</a>
      <a class="tb-me" href="${url('/dashboard.html')}" aria-label="Your progress — open the dashboard">
        <span class="tb-ring">
          <svg viewBox="0 0 48 48" aria-hidden="true">
            <defs><linearGradient id="tbRingGrad" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#34c8e8"/><stop offset="1" stop-color="#06768f"/></linearGradient></defs>
            <circle class="ring-bg" cx="24" cy="24" r="21" fill="none" stroke-width="4"/>
            <circle class="ring-fg" cx="24" cy="24" r="21" fill="none" stroke-width="4" pathLength="100" stroke-dasharray="100" stroke-dashoffset="100" data-ring/>
          </svg>
          <img src="${url('/assets/img/logo-2551.png')}" alt="" width="30" height="30">
        </span>
        <span class="tb-me-t"><b data-rank></b><span data-me-count></span></span>
      </a>
      ${accountSlot("account--topbar")}`;

    const toggle = bar.querySelector(".menu-toggle");
    toggle.addEventListener("click", () => {
      if (wideMQ.matches) setCollapsed(!sidebarCollapsed());
      else setDrawer(!document.body.classList.contains("nav-open"));
    });
    initSearch(bar.querySelector(".tb-search"));
    return bar;
  }

  function refreshTopbar(progress, doneCount, pct) {
    const ring = document.querySelector("[data-ring]");
    if (ring) ring.setAttribute("stroke-dashoffset", String(100 - pct));
    const rank = document.querySelector("[data-rank]");
    if (rank) rank.textContent = rankTitle(progress, doneCount);
    const cnt = document.querySelector("[data-me-count]");
    if (cnt) cnt.textContent = `${doneCount} of ${Progress.total()} lessons`;
  }

  function setDrawer(open) {
    document.body.classList.toggle("nav-open", open);
    document.querySelector(".portal-main").inert = open;
    document.querySelector(".skip-link").inert = open;
    syncMenuToggle();
    document.querySelector(open ? ".sb-close" : ".menu-toggle").focus({ preventScroll: true });
  }

  /* ---------------------------------------------------- SEARCH ---------- */
  // Everything a student might look for, from the manifest. Locked lessons
  // are findable on purpose: "is PathPlanner covered?" deserves an answer.
  function searchIndex() {
    const items = C.allLessons().map((l) => ({
      t: plain(l.t), s: `Unit ${l.unitNum} · ${plain(l.unitTitle)}`, href: l.ready ? l.href : null,
      badge: l.unitNum, kind: "lesson", id: l.id,
    }));
    C.readyResources().forEach((r) => items.push({ t: plain(r.t), s: plain(r.sub), href: r.href, kind: "ref" }));
    (C.exams || []).filter((e) => e.ready).forEach((e) => items.push({ t: plain(e.t), s: plain(e.sub), href: e.href, kind: "exam" }));
    return items;
  }

  function initSearch(box) {
    const input = box.querySelector("input");
    const list = box.querySelector(".tb-results");
    const narrow = matchMedia("(max-width: 560px)");
    const setHint = () => { input.placeholder = narrow.matches ? "Search" : "Search lessons"; };
    narrow.addEventListener("change", setHint);
    setHint();
    let index = null, hits = [], sel = 0;

    const open = (v) => {
      box.classList.toggle("is-open", v);
      list.inert = !v;
      input.setAttribute("aria-expanded", v);
      if (v && hits.length) input.setAttribute("aria-activedescendant", "tbr-" + sel);
      else input.removeAttribute("aria-activedescendant");
      if (!v) hits = [];
    };
    const mark = (text, terms) => {
      let out = esc(text);
      terms.forEach((t) => {
        const re = new RegExp(`(${esc(t).replace(/[.*+?^${}()|[\]\\]/g, "\\$&")})`, "ig");
        out = out.replace(re, "<mark>$1</mark>");
      });
      return out;
    };
    const render = () => {
      const q = input.value.trim().toLowerCase();
      if (!q) { open(false); list.innerHTML = ""; return; }
      index = index || searchIndex();
      const terms = q.split(/\s+/).filter(Boolean);
      hits = index
        .map((it) => {
          const hay = (it.t + " " + it.s).toLowerCase();
          if (!terms.every((t) => hay.includes(t))) return null;
          const title = it.t.toLowerCase();
          // title hits outrank unit-name hits; prefix hits outrank both
          const score = (title.startsWith(terms[0]) ? 0 : title.includes(terms[0]) ? 1 : 2) + (it.href ? 0 : 3);
          return { ...it, score };
        })
        .filter(Boolean)
        .sort((a, b) => a.score - b.score)
        .slice(0, 8);
      sel = 0;
      if (!hits.length) {
        list.innerHTML = `<div class="tb-empty">Nothing matches “${esc(input.value.trim())}”.</div>`;
      } else {
        list.innerHTML = hits.map((h, i) => {
          const ic = h.kind === "lesson" ? `<span class="tb-result-ic">${esc(h.badge)}</span>`
            : `<span class="tb-result-ic ref">${svg(h.kind === "exam" ? I.exam : I.book)}</span>`;
          const tag = h.kind !== "lesson" ? (h.kind === "exam" ? "Exam" : "Reference")
            : !h.href ? "Locked" : Progress.isDone(h.id) ? "Done" : "";
          const tagCls = tag === "Done" ? " done" : "";
          return `<a class="tb-result${i === sel ? " is-sel" : ""}" role="option" tabindex="-1" aria-selected="${i === sel}" id="tbr-${i}"${h.href ? ` href="${url(h.href)}"` : ' aria-disabled="true"'}>
            ${ic}<span><span class="tb-result-t">${mark(h.t, terms)}</span><span class="tb-result-s">${esc(h.s)}</span></span>
            ${tag ? `<span class="tb-result-tag${tagCls}">${tag}</span>` : ""}</a>`;
        }).join("");
      }
      open(true);
    };
    const move = (d) => {
      if (!hits.length) return;
      sel = (sel + d + hits.length) % hits.length;
      list.querySelectorAll(".tb-result").forEach((el, i) => {
        el.classList.toggle("is-sel", i === sel);
        el.setAttribute("aria-selected", String(i === sel));
      });
      list.querySelector(".is-sel")?.scrollIntoView({ block: "nearest" });
      input.setAttribute("aria-activedescendant", "tbr-" + sel);
    };

    input.addEventListener("input", render);
    box.addEventListener("focusout", (e) => {
      if (!box.contains(e.relatedTarget)) open(false);
    });
    input.addEventListener("focus", () => { if (input.value.trim()) render(); });
    input.addEventListener("keydown", (e) => {
      if (e.key === "ArrowDown") { e.preventDefault(); move(1); }
      else if (e.key === "ArrowUp") { e.preventDefault(); move(-1); }
      else if (e.key === "Enter") {
        const h = hits[sel];
        if (h && h.href) { e.preventDefault(); location.href = url(h.href); }
      } else if (e.key === "Escape") { input.value = ""; open(false); input.blur(); }
    });
    document.addEventListener("click", (e) => { if (!box.contains(e.target)) open(false); });

    // ⌘K / Ctrl+K anywhere; "/" only when the student isn't typing — lessons
    // are full of inputs and contenteditable blanks.
    document.addEventListener("keydown", (e) => {
      const typing = e.target.closest?.("input, textarea, select, [contenteditable='true'], [contenteditable='']");
      if ((e.key === "k" || e.key === "K") && (e.metaKey || e.ctrlKey)) {
        e.preventDefault();
        if (document.body.classList.contains("nav-open")) setDrawer(false);
        input.focus(); input.select();
      } else if (e.key === "/" && !typing && !e.metaKey && !e.ctrlKey && !e.altKey) {
        e.preventDefault(); input.focus();
      } else if (e.key === "Escape" && document.body.classList.contains("nav-open")) {
        setDrawer(false);
      }
    });
  }

  /* ---------------------------------------------------- PORTAL FOOT ----- */
  function buildPortalFoot() {
    const f = document.createElement("footer");
    f.className = "portal-foot";
    f.innerHTML = `
      <span>© 2551 Penguin Empire Robotics</span>
      <span><a href="https://docs.wpilib.org/" target="_blank" rel="noopener">WPILib docs ↗</a> · <a href="${url('/')}">About the academy</a></span>`;
    return f;
  }

  /* ---------------------------------------------------- HOME FOOTER ----- */
  function buildFooter() {
    const f = document.createElement("footer");
    f.className = "site-footer";
    const out = svg('M7 7h10v10 M7 17 17 7');
    const ext = (href, label) =>
      `<a href="${href}" target="_blank" rel="noopener">${label}${out}<span class="visually-hidden"> (opens in a new tab)</span></a>`;
    f.innerHTML = `
      <div class="container footer-grid">
        <div class="footer-brand">
          <img src="${url('/assets/img/logo-2551.png')}" alt="Penguin Empire Robotics 2551 logo" width="56" height="56">
          <div>
            <p class="footer-name">Penguin Empire Robotics</p>
            <p>FRC Team 2551. The programming onboarding academy: learn Java, then learn to make a robot move.</p>
          </div>
        </div>
        <nav class="footer-col" aria-labelledby="footer-learn">
          <h2 id="footer-learn">Learn</h2>
          <a href="${url('/dashboard.html')}">Your dashboard</a>
          <a href="${url('/syllabus.html')}">Full curriculum</a>
          <a href="${url('/lessons/java/what-is-programming.html')}">Phase 1 · Java and OOP</a>
          <a href="${url('/lessons/frc/moving-a-motor.html')}">Phase 2 · FRC robot</a>
        </nav>
        <nav class="footer-col" aria-labelledby="footer-ref">
          <h2 id="footer-ref">Reference</h2>
          ${ext("https://docs.wpilib.org/", "WPILib docs")}
          ${ext("https://docs.revrobotics.com/", "REV Robotics")}
          ${ext("https://docs.limelightvision.io/", "Limelight")}
          ${ext("https://pathplanner.dev/", "PathPlanner")}
        </nav>
      </div>
      <div class="container">
        <div class="footer-bottom">
          <span>© <span class="u-mono">2551</span> Penguin Empire Robotics · Built for new programmers</span>
          <span class="u-mono">Java · WPILib · Command-Based</span>
        </div>
      </div>`;
    return f;
  }

  /* ---------------------------------------------------- READING BAR ----- */
  function initReadingProgress() {
    const bar = document.querySelector(".topbar");
    const main = document.getElementById("main");
    if (!bar || !main) return;
    let top, travel, frame, previous;
    const paint = () => {
      frame = undefined;
      const progress = Math.min(1, Math.max(0, (window.scrollY - top) / travel)).toFixed(4);
      if (progress === previous) return;
      previous = progress;
      bar.style.setProperty("--read-progress", progress);
    };
    const schedule = () => { if (frame === undefined) frame = requestAnimationFrame(paint); };
    const measure = () => {
      const bounds = main.getBoundingClientRect();
      top = bounds.top + window.scrollY;
      travel = Math.max(1, bounds.height - window.innerHeight);
      schedule();
    };
    document.addEventListener("scroll", schedule, { passive: true });
    window.addEventListener("resize", measure, { passive: true });
    if ("ResizeObserver" in window) new ResizeObserver(measure).observe(main);
    measure();
  }

  /* ---------------------------------------------------- TOC RAIL -------- */
  // On wide screens the lesson's "On this page" list moves into a sticky rail
  // that tracks the section you're reading. The inline copy stays in the
  // markup and takes over again below the breakpoint.
  function initTocRail(main) {
    const toc = main.querySelector(".toc");
    if (!toc) return;
    const links = Array.from(toc.querySelectorAll('a[href^="#"]'));
    if (links.length < 3) return;

    const rail = document.createElement("aside");
    rail.className = "toc-rail";
    rail.setAttribute("aria-label", "On this page");
    const ol = toc.querySelector("ol").cloneNode(true);
    rail.innerHTML = `<div class="toc-rail-k">On this page</div>`;
    rail.appendChild(ol);
    main.appendChild(rail);
    main.classList.add("has-rail");

    const railLinks = Array.from(rail.querySelectorAll('a[href^="#"]'));
    const targets = railLinks.map((a) => document.getElementById(decodeURIComponent(a.hash.slice(1)))).filter(Boolean);
    if (!targets.length) return;

    // The active section is the last heading that has scrolled past the top
    // third. Measured on scroll (once per frame) rather than with an
    // IntersectionObserver, which misses jumps that land mid-section.
    const railMQ = matchMedia("(min-width: 1380px)");
    let current = null, queued = false;
    const update = () => {
      queued = false;
      if (!railMQ.matches || sidebarCollapsed()) return;
      let id = targets[0].id;
      for (const t of targets) { if (t.getBoundingClientRect().top < window.innerHeight * 0.35) id = t.id; }
      if (id === current) return;
      current = id;
      railLinks.forEach((a) => a.classList.toggle("is-active", decodeURIComponent(a.hash.slice(1)) === id));
    };
    const schedule = () => {
      if (queued || !railMQ.matches || sidebarCollapsed()) return;
      queued = true;
      requestAnimationFrame(update);
    };
    document.addEventListener("scroll", schedule, { passive: true });
    if ("ResizeObserver" in window) new ResizeObserver(schedule).observe(main);
    update();
  }

  /* ---------------------------------------------------- CONTINUE STATE -- */
  function refreshContinue(progress, doneCount) {
    if ((document.body.dataset.page || "home") !== "home") return;
    const cta = document.querySelector("[data-hero-cta]");
    if (!cta) return;
    const next = Progress.nextActivity(progress);
    const headerCta = document.querySelector("[data-home-cta]");
    if (headerCta) {
      headerCta.href = url(doneCount ? next?.href || "/syllabus.html" : "/lessons/java/what-is-programming.html");
      headerCta.textContent = doneCount ? "Continue" : "Start learning";
    }
    let strip = document.querySelector(".hero-resume");
    if (!doneCount) {
      cta.href = url("/lessons/java/what-is-programming.html");
      cta.textContent = "Start lesson 1";
      strip?.remove();
      return;
    }

    // The button stays short. Which lesson is next goes in the strip under it.
    if (next) {
      cta.href = url(next.href);
      cta.textContent = next.isExam ? (Progress.exam(next.trackId).attempted ? "Resume exam" : "Take the exam") : "Continue learning";
    } else {
      cta.href = url("/syllabus.html");
      cta.textContent = "Open the curriculum";
    }

    if (!strip) {
      strip = document.createElement("div");
      strip.className = "hero-resume";
      cta.closest(".hero-cta").after(strip);
    }
    strip.innerHTML = `
      <div class="hr-line">
        <span class="hr-label">${next ? `Next: ${esc(plain(next.t))}` : "Every lesson complete"}</span>
        <span class="hr-count">${doneCount} of ${Progress.total()} · <a href="${url('/dashboard.html')}">Dashboard</a></span>
      </div>
      <div class="progress-track"><div class="progress-fill" data-prog-fill></div></div>`;
  }

  /* ---------------------------------------------------- REDUCED MOTION -- */
  /* The global CSS rule in brand.css zeroes transition/animation durations,
     but it cannot stop a rAF loop or an IntersectionObserver callback — so
     every JS-driven animation checks this first. Read live, not cached, so a
     mid-session OS preference change is respected. */
  const reduceMotion = () =>
    window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  window.PEreduceMotion = reduceMotion;

  /* ---------------------------------------------------- SCROLL REVEAL --- */
  function countUp(el) {
    const target = Number(el.dataset.count);
    const suffix = el.dataset.suffix || "";
    if (!Number.isFinite(target)) return;
    const DUR = 900;
    const t0 = performance.now();
    el.textContent = "0" + suffix;
    const tick = (now) => {
      const p = Math.min(1, (now - t0) / DUR);
      const eased = 1 - Math.pow(1 - p, 3);        // ease-out cubic, matches --ease-out's feel
      el.textContent = Math.round(target * eased) + suffix;
      if (p < 1) requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  }

  function initReveal() {
    const items = Array.from(document.querySelectorAll(".reveal-on-scroll"));
    const stats = Array.from(document.querySelectorAll("[data-count]"));
    if (!items.length && !stats.length) return;

    // Reduced motion, or no observer support: settle everything immediately.
    // Stats keep their server-rendered values — nothing counts, nothing moves.
    if (reduceMotion() || !("IntersectionObserver" in window)) {
      items.forEach((el) => el.classList.add("in-view"));
      return;
    }

    const io = new IntersectionObserver((entries) => {
      entries.forEach((entry) => {
        if (!entry.isIntersecting) return;
        const el = entry.target;
        io.unobserve(el);                          // one-shot; never re-hides on scroll up
        if (el.dataset.count !== undefined) { countUp(el); return; }
        // Stagger only inside an explicit [data-stagger] row, where siblings
        // cross the threshold together. Vertical lists reveal one-by-one on
        // their own and would just feel laggy with an added delay.
        const parent = el.parentElement;
        if (parent && parent.dataset.stagger !== undefined) {
          const group = Array.from(parent.children).filter((c) =>
            c.classList.contains("reveal-on-scroll"));
          el.style.transitionDelay = group.indexOf(el) * 60 + "ms";
        }
        el.classList.add("in-view");
      });
    }, { rootMargin: "0px 0px -12% 0px", threshold: 0 });

    items.forEach((el) => io.observe(el));
    stats.forEach((el) => io.observe(el));
  }

  /* ---------------------------------------------------- PREV / NEXT ----- */
  function buildPrevNext(currentId) {
    const all = C.allLessons().filter((l) => l.ready);
    const i = all.findIndex((l) => l.id === currentId);
    if (i < 0) return null;
    const current = all[i];
    const exam = C.examFor(current.trackId);
    const prev = all[i - 1];
    const next = all[i + 1]?.trackId !== current.trackId && exam?.ready ? exam : all[i + 1];
    const wrap = document.createElement("nav");
    wrap.className = "lesson-nav";
    wrap.setAttribute("aria-label", "Lesson navigation");
    const card = (l, dir) => {
      if (!l) return `<span class="disabled"></span>`;
      const cls = dir === "next" ? "next" : "prev";
      const dis = l.ready ? "" : " disabled";
      const href = l.ready ? ` href="${url(l.href)}"` : "";
      const label = dir === "next" ? "Next →" : "← Previous";
      const title = l.ready ? l.t : l.t + " · locked";
      return `<a class="${cls}${dis}"${href}><span class="ln-dir">${label}</span><span class="ln-title">${title}</span></a>`;
    };
    wrap.innerHTML = card(prev, "prev") + card(next, "next");
    return wrap;
  }

  /* ---------------------------------------------------- ASSEMBLE -------- */
  let renderedLessons;
  function refreshProgressUI() {
    const wallet = document.querySelector("[data-balance]");
    if (wallet) {
      const state = Rewards.snapshot();
      const { balance, earned } = state;
      const text = balance.toLocaleString("en-US");
      if (wallet.textContent && wallet.textContent !== text && !reduceMotion()) {
        wallet.parentElement.animate([{ transform: "none" }, { transform: "scale(1.14)" }, { transform: "none" }], { duration: 320, easing: "ease-out" });
      }
      wallet.textContent = text;
      const dot = document.querySelector("[data-pack-ready]");
      if (dot) dot.hidden = !Rewards.affordable(state);
      wallet.parentElement.title = `${earned.toLocaleString("en-US")} credits earned · ${earned - balance} spent`;
      wallet.parentElement.setAttribute("aria-label", `${balance} credits — open rewards`);
    }
    const progress = Progress.all();
    const completed = C.allLessons().filter((lesson) => progress[lesson.id]);
    const examKey = C.exams.map((ex) => {
      const { attempted, score } = Progress.exam(ex.trackId);
      const label = document.querySelector(`[data-nav-exam="${ex.trackId}"]`);
      if (label) label.textContent = attempted ? `${score}/${attempted}` : "";
      return attempted + "/" + score;
    });
    const key = completed.map((lesson) => lesson.id).join(" ") + "|" + examKey.join(" ");
    if (key === renderedLessons) return;
    renderedLessons = key;
    const pct = Math.round(completed.length / Math.max(1, Progress.total()) * 100);
    refreshContinue(progress, completed.length);
    document.querySelectorAll("[data-prog-fill]").forEach((e) => (e.style.width = pct + "%"));
    document.querySelectorAll("[data-prog-text]").forEach((e) => (e.textContent = pct + "%"));
    document.querySelectorAll("[data-lesson-link]").forEach((a) => {
      a.classList.toggle("is-done", !!progress[a.dataset.lessonLink]);
    });
    refreshSidebar(progress, completed.length);
    refreshTopbar(progress, completed.length, pct);
  }

  function init() {
    const page = document.body.dataset.page || "home";
    const lessonId = document.body.dataset.lesson || null;
    const main = document.getElementById("main");

    // skip link
    const skip = document.createElement("a");
    skip.className = "skip-link"; skip.href = "#main"; skip.textContent = "Skip to content";
    document.body.prepend(skip);

    if (page === "home") {
      document.body.classList.add("layout-page");
      skip.after(buildHeader(page));
      document.body.appendChild(buildFooter());
    } else {
      document.body.classList.add("layout-portal");
      // Set before the shell exists so a saved collapse doesn't animate in.
      let sb = null;
      try { sb = localStorage.getItem(SIDEBAR_KEY); } catch {}
      document.documentElement.dataset.sidebar = sb === "collapsed" ? "collapsed" : "open";
      const shell = document.createElement("div");
      shell.className = "portal";
      const col = document.createElement("div");
      col.className = "portal-main";
      main.parentNode.insertBefore(shell, main);
      shell.appendChild(buildSidebar(lessonId, page));
      shell.appendChild(col);
      col.appendChild(buildTopbar());
      syncMenuToggle();
      col.appendChild(main);
      col.appendChild(buildPortalFoot());
      main.classList.add("panel");
      if (page === "dashboard") main.classList.add("panel--bare");

      const scrim = document.createElement("div");
      scrim.className = "scrim";
      scrim.addEventListener("click", () => setDrawer(false));
      document.body.appendChild(scrim);

      if (page === "lesson") {
        if (lessonId?.startsWith("frc-")) {
          const notes = document.createElement("a");
          notes.href = url("/reference/docs.html#season-2027");
          notes.className = "meta-item season-link";
          notes.innerHTML = `2027 beta ${svg(I.arrow)}`;
          main.querySelector(".lesson-meta")?.appendChild(notes);
        }
        const inner = main.querySelector(".content-inner") || main;
        const pn = buildPrevNext(lessonId);
        if (pn) inner.appendChild(pn);
        initTocRail(main);
      }
      if (page !== "rewards") initReadingProgress();

      // Keep the main menu visible on overview pages. Deep links scroll
      // only the sidebar, so opening a lesson never scrolls its content.
      const sc = document.querySelector(".sb-scroll");
      const cur = sc?.querySelector('[aria-current="page"]');
      if (sc && cur) {
        const off = cur.getBoundingClientRect().top - sc.getBoundingClientRect().top;
        if (off > sc.clientHeight * 0.6) sc.scrollTop = off - sc.clientHeight * 0.35;
      }
    }

    Progress.onChange(refreshProgressUI);
    refreshProgressUI();
    if (ACCOUNTS) {
      import(url("/assets/js/account.js"))
        .then((m) => m.start({ ...ACCOUNTS, progress: Progress, slots: document.querySelectorAll("[data-account]") }))
        // Without accounts the site still works as a guest; just drop the slot.
        .catch(() => document.querySelectorAll("[data-account]").forEach((el) => el.remove()));
    }
    Theme.apply(document.documentElement.dataset.theme || "light");
    window.PEfeel?.paint();
    initReveal();
    // Fetch a page when the pointer rests on its link, so opening it feels instant.
    if (page !== "home" && HTMLScriptElement.supports?.("speculationrules")) {
      const rules = document.createElement("script");
      rules.type = "speculationrules";
      rules.textContent = JSON.stringify({ prefetch: [{ where: { href_matches: BASE + "/*" }, eagerness: "moderate" }] });
      document.head.append(rules);
    }
  }

  window.PEsvg = svg; window.PEicons = I; window.PEurl = url; window.PEesc = esc;

  // The script sits after the content, so the shell can go up at once instead
  // of waiting for the whole document.
  if (document.getElementById("main")) init();
  else document.addEventListener("DOMContentLoaded", init);
})();
