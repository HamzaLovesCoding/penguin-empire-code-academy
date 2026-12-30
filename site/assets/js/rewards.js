/* Hardware cards. Each pack gets one row in an art sheet, with the last
   row of each sheet reserved for milestone cards. */
(function () {
  "use strict";
  const R = window.PErewards;
  const P = window.Progress;
  const { PEsvg: svg, PEicons: I, PEurl: url } = window;
  const root = document.getElementById("rewards-body");
  const dialog = document.getElementById("card-dialog");
  const details = document.getElementById("card-details");
  const number = (n) => String(n).padStart(2, "0");
  const lessons = (n) => `${n} lesson${n === 1 ? "" : "s"}`;

  const parts = [
    ["Spur Gear", "A small gear driving a larger one trades speed for torque. The two shafts turn in opposite directions."],
    ["Ball Bearing", "Tiny steel balls roll between two rings so a shaft can spin freely in the frame."],
    ["Timing Belt", "The teeth fit into grooves on the pulleys, keeping the shafts in sync as they turn."],
    ["Brushless Motor", "A controller switches current through coils in sequence. The rotor follows the moving magnetic field."],

    ["Traction Wheel", "A grippy tread pushes against the carpet to accelerate the robot."],
    ["Omni Wheel", "Small rollers let this wheel slide sideways while it drives forward."],
    ["Tank Tread", "A continuous loop wraps around several wheels, spreading contact over a longer patch of floor."],
    ["Swerve Module", "One motor steers the wheel and another spins it. Four modules together let a robot strafe while turning."],

    ["Battery", "A robot carries its own energy supply. When several motors draw lots of current, battery voltage can dip."],
    ["Ethernet Cable", "Carries data between devices like the robot radio and the main controller."],
    ["Power Hub", "Splits battery power into individual circuits for motors, controllers and other electronics."],
    ["Robot Controller", "Runs the team’s code, reads sensors and sends commands to the rest of the robot."],

    ["Limit Switch", "A moving part presses the lever, telling the code it has reached a known position."],
    ["Gyroscope", "Measures how fast the robot turns. Adding up those small changes gives an estimate of heading."],
    ["Ultrasonic Sensor", "Measures the round trip of a sound pulse. Half that travel distance is the range to the obstacle."],
    ["Vision Camera", "Feeds images to software that can recognize field markers and estimate the robot’s position."],

    ["Box Tube", "A hollow beam puts material near the outside, resisting bending without the mass of a solid bar."],
    ["Roller Chain", "Chain links engage the teeth of a sprocket to carry torque between shafts."],
    ["Air Cylinder", "Compressed air pushes a piston, turning stored energy into straight-line motion."],
    ["Elevator", "A carriage follows vertical rails to carry a mechanism to different scoring heights."],

    ["Compliant Wheel", "Flexible spokes let the wheel squash around a game piece and grip it."],
    ["Intake Roller", "Spinning wheels pull game pieces off the floor and into the robot."],
    ["Gripper", "Two jaws close around a game piece to hold it while the robot moves."],
    ["Robot Arm", "A pivot moves the tip along an arc. Reaching farther out increases the torque needed to hold the load."],
  ];
  const specials = [
    ["Frost Gear", "motion", 0, "Count the teeth on two meshed gears. If the driven gear has twice as many teeth, it spins at half the speed."],
    ["Solar Drive", "systems", 0, "Inside a planetary gearbox, several planet gears orbit a central sun gear."],
    ["Redline", "motion", 1, "This chassis turns by running its left and right wheels at different speeds."],
    ["Emerald Core", "systems", 1, "A processor runs the control loop over and over, reading inputs and updating outputs."],
    ["Night Sight", "motion", 2, "A ring of light around the lens helps reflective targets stand out from a dark background."],
    ["Pilot Ice", "systems", 2, "Joysticks give a range of values. A small deadband helps keep the robot still when the sticks are released."],
    ["Neon Ascent", "systems", 3, "This elevator bot can keep its gripper level as it rises. Its center of mass rises, too."],
    ["Golden Empire", "motion", 3, "The drivetrain puts the gripper in reach. The arm lifts the game piece while the base keeps the robot balanced."],
  ];
  const cards = parts.map(([name, fact], id) => ({
    id, name, fact, pack: R.packs[Math.floor(id / 4)],
    sheet: id < 12 ? "motion" : "systems", tile: id % 12,
    rarity: ["Common", "Common", "Uncommon", "Rare"][id % 4],
  }));
  specials.forEach(([name, sheet, col, fact], i) => cards.push({
    id: parts.length + i, name, sheet, tile: 12 + col, fact, goal: R.milestones[i],
    rarity: i < 5 ? "Epic" : "Legendary",
  }));

  const owned = (card, state) => card.pack ? state.drawn.has(card.id) : state.count >= card.goal;
  const inPack = (pack) => cards.filter((c) => c.pack === pack);
  const found = (pack) => inPack(pack).filter((c) => owned(c, state)).length;
  // Rounding the Rare down keeps every mix of remaining cards adding up to 100.
  const chance = (card) => {
    const odds = R.odds(card.pack.id, state).get(card.id);
    return `${card.rarity === "Rare" ? Math.floor(odds) : Math.round(odds)}%`;
  };
  const art = (card) => `<span class="part-art ${card.sheet}" aria-hidden="true"
    style="--x:${card.tile % 4 * 100 / 3}%;--y:${Math.floor(card.tile / 4) * 100 / 3}%"></span>`;
  const price = (value) => `${svg(I.credit, "credit-icon")}${value}<span class="visually-hidden"> credits</span>`;

  function packTile(pack) {
    const have = found(pack);
    const reserved = inPack(pack).some((c) => state.pending.has(c.id));
    const status = have === 4 ? `${svg(I.check)} Complete` : reserved ? "Reserved" : price(pack.cost);
    const cover = inPack(pack).find((card) => card.rarity === "Rare");
    return `<button class="pack-tile" type="button" data-pack="${pack.id}" aria-haspopup="dialog">
      <span class="pack-stack" aria-hidden="true"><span class="pack-cover">${art(cover)}</span></span>
      <span class="pack-meta">
        <b>${pack.name}</b><span class="pack-price${have === 4 ? " owned" : ""}">${status}</span>
      </span>
      <span class="visually-hidden">${have} of 4 found</span>
    </button>`;
  }

  const icons = {
    star: "M12 3l2.8 5.7 6.3.9-4.5 4.5 1 6.3-5.6-3-5.6 3 1-6.3-4.5-4.5 6.3-.9z",
    filter: "M3 7h4m4 0h10M3 17h10m4 0h4M11 7a2 2 0 1 1-4 0 2 2 0 1 1 4 0M17 17a2 2 0 1 1-4 0 2 2 0 1 1 4 0",
    replay: "M4 10a8 8 0 1 1 1 6M4 4v6h6",
    back: "M15 6l-6 6 6 6",
  };
  const icon = (d) => `<span aria-hidden="true" class="reward-icon">${svg(d)}</span>`;
  const milestoneCards = cards.filter((c) => c.goal);
  const sets = R.packs.map((pack) => ({ name: pack.name, pack, cards: inPack(pack) }));
  sets.push({ name: "Milestones", cards: milestoneCards });
  const rarities = [...new Set(cards.map((c) => c.rarity))];
  const source = (card) => card.pack ? `${card.pack.name} pack` : lessons(card.goal);
  const snapshot = () => ({ ...R.snapshot(), saved: R.savedCards() });
  let state = snapshot();

  function cardTile(card, preview = false) {
    const have = owned(card, state);
    const locked = !preview && !have;
    const saved = state.saved.has(card.id);
    // Milestone cards have no pack, so only a pack preview can show a chance.
    const status = !preview ? "" : have ? `${svg(I.check)} Owned` : state.pending.has(card.id) ? "Reserved" : `${chance(card)} chance`;
    return `<button class="card-tile${locked ? " locked" : ""}" data-card="${card.id}" type="button"${preview ? "" : ' aria-haspopup="dialog"'}>
      <span class="card-face" data-rarity="${card.rarity}">
        <span class="card-index">
          <span>#${number(card.id + 1)}</span>
          ${saved || preview ? `<span class="marked"${saved ? "" : " hidden"}>${icon(icons.star)}<span class="visually-hidden">Saved</span></span>` : ""}
          ${locked ? icon(I.lock) : ""}
        </span>
        ${art(card)}
        <b>${card.name}</b>
        <span class="rarity">${card.rarity}</span>
        ${preview && card !== drawn ? `<span class="card-chance${have ? " owned" : ""}">${status}</span>` : ""}
      </span>
      ${preview ? "" : `<span class="visually-hidden">${locked ? "Locked" : "Collected"}, ${source(card)}</span>`}
    </button>`;
  }

  /* Collection */
  const defaults = { scope: "all", search: "", set: "", rarity: "", sort: "sets" };
  let filters = { ...defaults };
  let leadPack;
  const options = (names) => names.map((name) => `<option>${name}</option>`).join("");

  function mountCollection() {
    root.innerHTML = `<div class="collection-tools">
      <div class="scopes" role="group" aria-label="Show cards">
        <button type="button" data-scope="all">All</button>
        <button type="button" data-scope="owned">Owned</button>
        <button type="button" data-scope="missing">Missing</button>
        <button type="button" data-scope="saved">${icon(icons.star)} Saved</button>
      </div>
      <div class="find-cards">
        <label class="card-search">${icon(I.search)}<span class="visually-hidden">Find a card by name, number or set</span>
          <input type="search" placeholder="Search cards" autocomplete="off" data-filter="search">
        </label>
        <button class="toggle-filters" type="button" aria-controls="card-filters" aria-expanded="false">
          ${icon(icons.filter)} Filters<span class="filter-count" hidden></span>
        </button>
      </div>
      <div id="card-filters" hidden>
        <label>Set<select data-filter="set"><option value="">All sets</option>${options(sets.map((s) => s.name))}</select></label>
        <label>Rarity<select data-filter="rarity"><option value="">All rarities</option>${options(rarities)}</select></label>
        <label>Sort by<select data-filter="sort">
          <option value="sets">By set</option><option value="number">Card number</option>
          <option value="name">Name A–Z</option><option value="rarity">Rarest first</option>
        </select></label>
      </div>
    </div>
    <div class="result-info" hidden><span></span><button type="button" class="text-action" data-clear>Clear filters</button></div>
    <span class="visually-hidden" role="status" id="result-count"></span>
    <div class="binder"></div>`;
    root.querySelectorAll("[data-filter]").forEach((control) => {
      control.value = filters[control.dataset.filter];
    });
  }

  function matches(card) {
    const { scope, search, rarity, set } = filters;
    const have = owned(card, state);
    if (scope === "saved" && !state.saved.has(card.id)) return false;
    if ((scope === "owned" && !have) || (scope === "missing" && have)) return false;
    if (rarity && rarity !== card.rarity) return false;
    const group = card.pack?.name || "Milestones";
    if (set && set !== group) return false;
    const q = search.trim().toLowerCase();
    if (/^#?\d+$/.test(q)) return card.id + 1 === Number(q.replace("#", ""));
    return `${card.name} ${group}`.toLowerCase().includes(q);
  }

  const grid = (list) => `<div class="card-grid">${list.map((c) => cardTile(c)).join("")}</div>`;
  function shelf(group, list) {
    const visible = group.cards.filter((c) => list.includes(c));
    if (!visible.length) return "";
    const count = group.cards.filter((c) => owned(c, state)).length;
    const full = count === group.cards.length;
    const action = group.pack
      ? `<button type="button" class="text-action" data-pack="${group.pack.id}" aria-label="View ${group.name} pack" aria-haspopup="dialog">View pack ${icon(I.chevron)}</button>`
      : `<a class="text-action" href="#milestones">View path ${icon(I.chevron)}</a>`;
    return `<section class="card-set">
      <div class="set-heading">
        <h2>${group.name}</h2>
        <span class="set-size${full ? " complete" : ""}">${full ? icon(I.check) : ""}${count}/${group.cards.length}<span class="visually-hidden"> collected</span></span>
        ${action}
      </div>
      ${grid(visible)}
    </section>`;
  }

  function emptyCollection() {
    const empty = (title, hint, action) => `<div class="binder-empty">
      <h2>${title}</h2><p>${hint}</p>${action}
    </div>`;
    if (filters.scope === "saved" && !state.saved.size) {
      return empty("No saved cards yet", "Open any card and select the star to keep it here.", '<button class="text-action" data-clear>Browse all cards</button>');
    }
    if (filters.scope === "owned" && !state.cards) {
      return empty("No cards yet", "Open a pack for a random piece. Finish three lessons to earn Frost Gear.", '<a class="text-action" href="#shop">Browse packs →</a>');
    }
    if (filters.scope === "missing" && state.cards === cards.length) {
      return empty("You have every card", "You found all 24 pack pieces and earned all eight milestones.", '<button class="text-action" data-clear>See all cards</button>');
    }
    return empty("No matching cards", "Try another name or change your filters.", '<button class="text-action" data-clear>Clear filters</button>');
  }

  function renderCollection() {
    if (!root.querySelector(".collection-tools")) mountCollection();
    root.querySelectorAll("[data-scope]").forEach((el) => {
      el.setAttribute("aria-pressed", String(el.dataset.scope === filters.scope));
    });
    const count = ["rarity", "set", "sort"].filter((k) => filters[k] !== defaults[k]).length;
    const badge = root.querySelector(".filter-count");
    badge.hidden = !count;
    badge.textContent = count;
    const list = cards.filter(matches);
    const label = `${list.length} card${list.length === 1 ? "" : "s"}`;
    const results = root.querySelector(".result-info");
    results.hidden = !list.length || (!count && !filters.search.trim());
    results.querySelector("span").textContent = [label, filters.set, filters.rarity].filter(Boolean).join(", ");
    root.querySelector("#result-count").textContent = label;

    const binder = root.querySelector(".binder");
    if (!list.length) binder.innerHTML = emptyCollection();
    else if (filters.sort === "sets" && filters.scope !== "saved" && !filters.search.trim() && !filters.rarity) {
      const rank = (s) => s.pack && s.pack.id === leadPack
        ? 2 : Number(s.cards.some((c) => owned(c, state)));
      binder.innerHTML = sets.slice().sort((a, b) => rank(b) - rank(a)).map((s) => shelf(s, list)).join("");
    } else {
      if (filters.sort === "name") list.sort((a, b) => a.name.localeCompare(b.name));
      if (filters.sort === "rarity") list.sort((a, b) => rarities.indexOf(b.rarity) - rarities.indexOf(a.rarity));
      binder.innerHTML = grid(list);
    }
  }

  /* Milestones */
  let hideEarned = false;
  function milestoneProgress(card) {
    const total = Math.min(state.count, card.goal);
    const left = card.goal - total;
    return `<div class="goal-progress">
      <div><span><b>${total}</b> / ${lessons(card.goal)}</span><span>${left ? `${left} left` : "Earned"}</span></div>
      <progress value="${total}" max="${card.goal}" aria-label="Lessons toward ${card.name}"></progress>
    </div>`;
  }

  function nextLesson() {
    const lesson = state.next;
    if (!lesson) return `<a class="next-lesson" href="#collection">View collection ${icon(I.chevron)}</a>`;
    return `<a class="next-lesson" href="${url(lesson.href)}">
      <span><small>${state.count ? "Next lesson" : "First lesson"}, ${lesson.dur}</small><b>${window.PEesc(lesson.t)}</b></span>
      ${icon(I.chevron)}
    </a>`;
  }

  function renderMilestones(earned) {
    const complete = earned === milestoneCards.length;
    const current = complete ? milestoneCards.at(-1) : milestoneCards[earned];
    const canHide = earned > 0 && !complete;
    const hiding = canHide && hideEarned;
    const path = milestoneCards.map((c, i) => {
      const done = i < earned;
      if (hiding && done) return "";
      const next = i === earned;
      return `<li>
        <button type="button" class="milestone-row${done ? " earned" : next ? " current" : ""}" data-card="${c.id}" aria-haspopup="dialog"${next ? ' aria-current="step"' : ""}>
          <span class="step-mark">${done ? icon(I.check) : next ? "<i></i>" : icon(I.lock)}</span>
          <span class="step-part">${art(c)}</span>
          <span class="step-info"><b>${c.name}</b><span>${lessons(c.goal)}</span></span>
          <span class="step-state${!done && !next ? " visually-hidden" : ""}">${done ? "Earned" : next ? "Next" : "Locked"}</span>
          ${icon(I.chevron)}
        </button>
      </li>`;
    }).join("");
    root.innerHTML = `<div class="milestone-layout">
      <section class="goal-focus" aria-label="${complete ? "All milestones earned" : "Next milestone"}">
        <button type="button" class="goal-art" data-card="${current.id}" aria-label="View ${current.name}" aria-haspopup="dialog">
          <span class="goal-number">#${number(current.id + 1)}</span>
          ${art(current)}
        </button>
        <div class="goal-body">
          <div class="goal-label" data-rarity="${current.rarity}"><h2>${current.name}</h2><span class="rarity">${current.rarity}</span></div>
          ${milestoneProgress(current)}
          ${nextLesson()}
        </div>
      </section>
      <section class="milestone-path">
        <div class="set-heading">
          <h2>Lesson path</h2>
          ${canHide ? `<label class="hide-earned"><input type="checkbox"${hiding ? " checked" : ""}>Hide earned</label>` : ""}
        </div>
        <ol>${path}</ol>
      </section>
    </div>`;
  }

  const caption = document.getElementById("rewards-caption");
  const counter = document.querySelector("[data-card-count]");
  const meter = document.querySelector(".collection-progress .progress-fill");
  const tabs = document.querySelectorAll(".rewards-nav a");

  function render() {
    const view = ["#collection", "#milestones"].includes(location.hash) ? location.hash : "#shop";
    const earned = milestoneCards.filter((c) => owned(c, state)).length;
    counter.textContent = `${state.cards}/${cards.length}`;
    meter.style.width = `${100 * state.cards / cards.length}%`;
    tabs.forEach((a) => {
      if (a.hash === view) a.setAttribute("aria-current", "page");
      else a.removeAttribute("aria-current");
    });

    if (view === "#collection") {
      caption.textContent = state.cards === cards.length ? "Your collection is complete."
        : `${state.drawn.size} of ${parts.length} pack pieces and ${earned} of ${milestoneCards.length} milestones`;
      renderCollection();
    } else if (view === "#milestones") {
      caption.textContent = `${earned} of ${milestoneCards.length} milestone cards earned`;
      renderMilestones(earned);
    } else {
      caption.textContent = state.pending.size ? "Credits were spent on two devices. Reserved pieces unlock as you earn more."
        : state.drawn.size === parts.length ? "You’ve found every piece."
        : `${R.perLesson} credits per lesson, one random piece per pack`;
      root.innerHTML = `<div class="pack-grid">${R.packs.map(packTile).join("")}</div>`;
    }
  }

  /* One dialog for card details and pack previews */
  const learn = () => `<a class="btn btn--primary" href="${url(state.next?.href || "/syllabus.html")}">
    ${state.count ? "Continue learning" : "Start a lesson"} ${icon(I.chevron)}
  </a>`;

  // `drawn` is the card just opened, shown on its own until the student moves on.
  let selected, opener, fromPack, sequence, drawn = null;
  // Holds back the page behind the dialog, which would give the draw away.
  let drawing = false;
  const close = dialog.querySelector(".card-close");
  function cardDetails(card) {
    const have = owned(card, state);
    const saved = state.saved.has(card.id);
    const action = card.pack
      ? `<button class="btn btn--ghost" type="button" data-pack="${card.pack.id}">${fromPack ? "Back to" : "View"} pack</button>`
      : have ? "" : learn();
    const position = sequence.indexOf(card);
    return `<div class="inspect">
      <div class="inspect-art" data-rarity="${card.rarity}">${art(card)}</div>
      <div class="inspect-info">
        <div class="card-index" data-rarity="${card.rarity}">#${number(card.id + 1)}<span class="rarity">${card.rarity}</span></div>
        <h2 id="card-title" aria-live="polite">${card.name}</h2>
        <p>${card.fact}</p>
        ${card.goal && !have ? milestoneProgress(card) :
          `<div class="card-source">${icon(have ? I.check : I.lock)} ${source(card)}${have ? "" : state.pending.has(card.id) ? ", reserved" : `, ${chance(card)} chance`}</div>`}
        ${action}
      </div>
    </div>
    <div class="inspect-actions">
      <button type="button" data-save aria-pressed="${saved}">${icon(icons.star)} ${saved ? "Saved" : "Save"}</button>
      <span role="status" class="save-message"></span>
      ${sequence.length > 1 ? `<div class="step-cards">
        <button type="button" data-step="-1" aria-label="Previous card">${icon(icons.back)}</button>
        <span>${position + 1} / ${sequence.length}</span>
        <button type="button" data-step="1" aria-label="Next card">${icon(I.chevron)}</button>
      </div>` : ""}
    </div>`;
  }

  function packDetails(pack) {
    const have = found(pack);
    const short = pack.cost - state.balance;
    const canOpen = have < 4 && !state.pending.size && short <= 0;
    const collection = (style) => `<a class="btn btn--${style}" href="#collection" data-collection>View collection</a>`;
    const buy = (label) => `<button class="btn btn--primary" type="button" data-buy>${label} for ${pack.cost} credits</button>`;
    let message, action;
    if (drawn) {
      message = have === 4 ? "Set complete" : `${have} of 4 found`;
      action = `<button class="text-action" type="button" data-replay>${icon(icons.replay)} Replay</button>
        ${canOpen ? collection("ghost") + buy("Open another") : collection("primary")}`;
    } else if (have === 4) {
      message = "Set complete";
      action = collection("primary");
    } else if (canOpen) {
      message = `You get one of ${have ? "the pieces you’re missing" : "these pieces"}`;
      action = buy("Open");
    } else {
      message = state.pending.size ? "Earn more credits to unlock your reserved pieces."
        : `${pack.cost} credits, ${lessons(Math.ceil(short / R.perLesson))} to go`;
      action = learn();
    }
    return `<h2 id="card-title">${pack.name}</h2>
      <div class="pack-cards${drawn ? " is-draw" : ""}">${(drawn ? [drawn] : inPack(pack)).map((c) => cardTile(c, true)).join("")}</div>
      <div class="pack-bottom"><span role="status">${message}</span>${action}</div>`;
  }

  const isPack = () => R.packs.includes(selected);
  const selector = (tile) => tile.hasAttribute("data-card")
    ? `[data-card="${tile.dataset.card}"]` : `[data-pack="${tile.dataset.pack}"]`;
  let opening;
  function showDetails() {
    opening?.finish();
    if (!isPack() && !fromPack) {
      const visible = [...root.querySelectorAll(".milestone-row, .binder [data-card]")].map((el) => cards[el.dataset.card]);
      // Keep a removed favorite open for undo, then leave it out on the next step.
      if (!visible.includes(selected)) visible.splice(sequence.indexOf(selected), 0, selected);
      sequence = visible;
    }
    details.innerHTML = isPack() ? packDetails(selected) : cardDetails(selected);
  }

  function show(btn) {
    if (!btn) return;
    const backTo = fromPack && dialog.open ? selected.id : null;
    fromPack = !!btn.closest(".pack-cards");
    if (btn.hasAttribute("data-pack")) {
      selected = R.packs.find((p) => p.id === Number(btn.dataset.pack));
    } else {
      selected = cards[Number(btn.dataset.card)];
      if (fromPack) sequence = inPack(selected.pack);
    }
    drawn = null;
    showDetails();
    dialog.scrollTop = 0;
    if (dialog.open) (details.querySelector(`[data-card="${backTo}"]`) || close).focus();
    else {
      opener = btn.matches(".milestone-row") ? ".milestone-row" + selector(btn) : selector(btn);
      dialog.showModal();
    }
  }

  function stepCard(direction) {
    if (isPack() || sequence.length < 2) return;
    const index = (sequence.indexOf(selected) + direction + sequence.length) % sequence.length;
    selected = sequence[index];
    showDetails();
    (details.querySelector(`[data-step="${direction}"]`) || details.querySelector("[data-save]")).focus({ preventScroll: true });
    dialog.scrollTop = 0;
  }

  function reveal() {
    if (!drawn || opening) return;
    const cover = inPack(selected).at(-1);
    opening = window.PEopenPack?.(details, selected, art(cover), drawn.rarity, () => {
      opening = null;
      drawing = false;
      render();
    });
    // No opening to time it to, such as with reduced motion.
    if (!opening) window.PEfeel?.sound(drawn.rarity);
  }

  function updateFilter(event) {
    const control = event.target;
    if (!control.matches("[data-filter]")) return;
    filters[control.dataset.filter] = control.value;
    renderCollection();
  }
  root.addEventListener("input", updateFilter);
  root.addEventListener("change", (event) => {
    if (event.target.matches(".hide-earned input")) {
      hideEarned = event.target.checked;
      render();
      root.querySelector(".hide-earned input")?.focus({ preventScroll: true });
    }
  });
  root.addEventListener("click", (event) => {
    const btn = event.target.closest("button");
    if (!btn) return;
    if (btn.matches(".toggle-filters")) {
      const panel = root.querySelector("#card-filters");
      panel.hidden = !panel.hidden;
      btn.setAttribute("aria-expanded", String(!panel.hidden));
    } else if (btn.matches("[data-scope]")) {
      filters.scope = btn.dataset.scope;
      renderCollection();
    } else if (btn.matches("[data-clear]")) {
      filters = { ...defaults };
      mountCollection();
      renderCollection();
      root.querySelector("[data-filter=search]").focus({ preventScroll: true });
    } else show(btn.closest("[data-card], [data-pack]"));
  });

  dialog.addEventListener("close", () => {
    if (dialog.open) return;
    opening?.finish();
    details.replaceChildren();
    (root.querySelector(opener) || root.querySelector('[data-scope][aria-pressed="true"]'))?.focus({ preventScroll: true });
  });
  dialog.addEventListener("keydown", (event) => {
    if (event.altKey || event.metaKey || event.ctrlKey || isPack()) return;
    if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
      event.preventDefault();
      stepCard(event.key === "ArrowLeft" ? -1 : 1);
    }
  });
  dialog.addEventListener("click", (event) => {
    const btn = event.target.closest("button, a");
    if (event.target === dialog || btn === close) return dialog.close();
    if (!btn) return;
    if (btn.matches("[data-collection]")) {
      filters = { ...defaults };
      leadPack = selected.id;
      dialog.close();
      if (location.hash === "#collection") {
        mountCollection();
        navigate();
      }
    } else if (btn.matches("[data-buy]")) {
      // The second half of a double-click would land on "Open another".
      if (event.detail > 1) return;
      drawing = true;
      const id = R.open(selected.id);
      drawn = id === null ? null : cards[id];
      showDetails();
      if (drawn) reveal();
      else if (details.querySelector("[data-buy]")) {
        details.querySelector('[role="status"]').textContent = "Couldn’t open this pack. Check browser storage and try again.";
      }
      if (!opening) {
        drawing = false;
        render();
        details.querySelector(".btn").focus();
      }
    } else if (btn.matches("[data-replay]")) reveal();
    else if (btn.matches("[data-step]")) stepCard(Number(btn.dataset.step));
    else if (btn.matches("[data-save]")) {
      const save = !state.saved.has(selected.id);
      R.setSaved(selected.id, save);
      if (save !== state.saved.has(selected.id)) details.querySelector(".save-message").textContent = "Couldn’t save";
    } else show(btn.closest("[data-pack], [data-card]"));
  });

  P.onChange(() => {
    const active = document.activeElement;
    const tile = active.closest("[data-card], [data-pack]");
    const prev = state;
    state = snapshot();
    if (!drawing) render();
    if (dialog.open) {
      if (isPack()) {
        // A save in another tab can update the pack without interrupting the reveal.
        details.querySelectorAll("[data-card]").forEach((el) => {
          el.querySelector(".marked").hidden = !state.saved.has(Number(el.dataset.card));
        });
        if (drawn && !owned(drawn, state)) drawn = null;
        if (opening && drawn) return;
        if (prev.balance === state.balance && prev.next?.id === state.next?.id &&
            prev.drawn.size === state.drawn.size && prev.pending.size === state.pending.size) return;
      }
      showDetails();
      if (active.matches("[data-save]")) details.querySelector("[data-save]")?.focus({ preventScroll: true });
      if (active.matches(".btn")) details.querySelector(".btn")?.focus({ preventScroll: true });
    }
    const scope = dialog.open ? details : root;
    if (tile) scope.querySelector(selector(tile))?.focus({ preventScroll: true });
  });
  function navigate() {
    if (dialog.open) dialog.close();
    // A lesson can link straight to the new card. On reload, keep the path.
    const card = cards.find((c) => c.goal && location.hash === `#milestone-${c.goal}`);
    if (card) {
      history.replaceState(null, "", "#milestones");
      hideEarned = false;
    }
    render();
    if (card) {
      const tile = root.querySelector(`.milestone-row[data-card="${card.id}"]`);
      tile.scrollIntoView({ block: "center", behavior: "instant" });
      show(tile);
    } else if (location.hash) window.scrollTo({ top: 0, behavior: "instant" });
  }
  window.addEventListener("hashchange", navigate);
  document.addEventListener("DOMContentLoaded", navigate);
})();
