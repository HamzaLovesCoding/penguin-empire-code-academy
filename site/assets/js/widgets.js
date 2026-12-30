/* ============================================================================
   widgets.js · interactive lesson widgets
   - syntax highlight + copy buttons
   - live Java sandbox (OneCompiler embed, runs real Java)
   - fill-in-the-blank, predict-output / short answer, multiple choice
   - checkpoint quiz (scored), drag-to-order, reveal, mark-complete
   ============================================================================ */
(function () {
  "use strict";
  const $$ = (s, r = document) => Array.from((r || document).querySelectorAll(s));
  const svg = window.PEsvg || (() => "");
  const I = window.PEicons || {};
  const reduceMotion = window.PEreduceMotion || (() => false);
  const feel = window.PEfeel || { sound() {}, confetti() {} };

  const FB_GOOD = (msg) =>
    `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M20 6 9 17l-5-5"/></svg><span>${msg}</span>`;
  const FB_BAD = (msg) =>
    `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M18 6 6 18M6 6l12 12"/></svg><span>${msg}</span>`;

  function setFeedback(el, ok, msg) {
    if (!el) return;
    el.className = "feedback show " + (ok ? "good" : "bad");
    el.innerHTML = ok ? FB_GOOD(msg) : FB_BAD(msg);
  }
  const norm = (s) => (s || "").replace(/\s+/g, " ").trim();

  const progress = window.Progress;
  const lesson = document.body.dataset.lesson;
  const exam = document.body.dataset.exam;
  const practice = "practice." + lesson;
  const tasks = [];

  // Only tasks we can grade in the browser count. Hardware checklists,
  // exploratory diagrams and the third-party editor are independent.
  function indexTasks() {
    if (!lesson) return;
    $$(".challenge, .checkpoint, .canid, .dspanel").forEach((el) => {
      el.dataset.step = tasks.length;
      el.id ||= "practice-" + (tasks.length + 1);
      const count = $$(".ds-case", el).length || 1;
      for (let i = 0; i < count; i++) tasks.push({ el, offset: i });
    });
  }

  // This visit only, for the finish screen: tries per task, and how many were
  // right first time in a row.
  const visit = { tries: new Map(), firstTry: 0, run: 0, best: 0, onChange() {} };

  function react(el, passed, step) {
    if (step !== undefined && !(progress.checklistDone(practice, step) && !visit.tries.has(step))) {
      const tries = (visit.tries.get(step) || 0) + 1;
      visit.tries.set(step, tries);
      if (!passed) visit.run = 0;
      else if (tries === 1) {
        visit.firstTry++;
        visit.best = Math.max(visit.best, ++visit.run);
      }
    }
    feel.sound(passed ? "right" : "wrong", visit.run);
    el.classList.remove("was-right", "was-wrong");
    void el.offsetWidth;                      // restart the animation on a second try
    el.classList.add(passed ? "was-right" : "was-wrong");
    visit.onChange();
    // Low on the screen, the explanation would open out of sight.
    if (el.matches(".challenge")) requestAnimationFrame(() => el.querySelector(".feedback.show")?.scrollIntoView({ block: "nearest" }));
  }

  function record(el, passed, offset = 0) {
    react(el, passed, lesson ? Number(el.dataset.step) + offset : undefined);
    if (exam) {
      const part = el.dataset.part;
      if (part) saveExam(part, Number(passed));
    } else if (lesson && passed) {
      const step = Number(el.dataset.step) + offset;
      if (!progress.checklistDone(practice, step)) progress.setChecklistStep(practice, step, true);
    }
  }

  function saveExam(part, score) {
    const key = "exam." + exam + "." + part;
    if (!progress.checklistDone(key, score)) progress.setChecklistStep(key, score, true);
  }

  /* ===================================================== highlight ===== */
  function highlight() {
    if (!window.hljs) return;
    $$(".code pre code").forEach((code) => {
      if (code.dataset.hl) return;
      // Lessons leave the language off console output, which guessing would
      // color as code. Exams and reference pages leave it off real Java.
      if (!lesson || /language-/.test(code.className)) window.hljs.highlightElement(code);
      code.dataset.hl = "1";
      const block = code.closest(".code");
      if (block && block.classList.contains("with-lines")) addLines(code);
    });
  }
  // Wraps each source line in its own block so CSS can number it.
  function addLines(code) {
    const lines = code.innerHTML.replace(/\n$/, "").split("\n");
    // A highlight can run past the end of a line, as a long method signature
    // does. Close it there and reopen it on the next, or that line would nest.
    const open = [];
    code.innerHTML = lines.map((l) => {
      const start = open.join("");
      for (const [tag] of l.matchAll(/<span[^>]*>|<\/span>/g)) tag === "</span>" ? open.pop() : open.push(tag);
      // The newline sits inside its line. Between two display:block lines it
      // would show as an extra blank row.
      return `<span class="line">${start}${l}${"</span>".repeat(open.length)}\n</span>`;
    }).join("");
  }

  /* ===================================================== copy =========== */
  async function copyCode(button, text) {
    const label = button.querySelector("span");
    try {
      await navigator.clipboard.writeText(text);
      button.classList.add("copied");
      label.textContent = "Copied";
    } catch {
      label.textContent = "Copy blocked";
    }
    setTimeout(() => { button.classList.remove("copied"); label.textContent = "Copy"; }, 1800);
  }

  function copyButtons() {
    $$(".code").forEach((block) => {
      const head = block.querySelector(".code-head");
      if (!head || head.querySelector(".copy-btn")) return;
      // Lets a long path wrap after a slash instead of inside a name.
      const file = head.querySelector(".code-file");
      if (file) file.innerHTML = file.innerHTML.replace(/\/(?=\w)(?![^<]*>)/g, "/<wbr>");
      const btn = document.createElement("button");
      btn.className = "copy-btn";
      btn.type = "button";
      btn.innerHTML = `${svg(I.copy || "M9 9h10v10H9zM5 15H4V4a1 1 0 0 1 1-1h10v1")}<span>Copy</span>`;
      btn.addEventListener("click", async () => {
        const text = block.querySelector("pre")?.textContent.replace(/\n$/, "") || "";
        await copyCode(btn, text);
      });
      head.appendChild(btn);
    });
  }

  /* ===================================================== PenguinSim ==== */
  // WPILib doesn't exist inside OneCompiler, so FRC lessons mark their sandbox
  // <div class="sandbox" data-compiler data-sim> and we append a plain-Java
  // teaching shim (fake SparkMax / PIDController / CommandScheduler / ...) so
  // robot-shaped code actually runs. Fetched once, shared by every sandbox.
  const SIM_URL = (window.SITE_BASE || "") + "/assets/js/sim/penguinsim.java.txt";
  let simPromise = null;
  function loadSim() {
    if (!simPromise) {
      simPromise = fetch(SIM_URL)
        .then((r) => (r.ok ? r.text() : Promise.reject(new Error("HTTP " + r.status))))
        .catch((e) => { console.warn("PenguinSim failed to load:", e.message); return null; });
    }
    return simPromise;
  }

  /* ===================================================== live sandbox == */
  // <div class="sandbox" data-compiler><script type="text/x-java" class="sb-src">CODE</script></div>
  function sandboxes() {
    $$(".sandbox[data-compiler]").forEach((box) => {
      if (box.dataset.ready) return;
      box.dataset.ready = "1";
      const srcEl = box.querySelector(".sb-src");
      const code = srcEl ? srcEl.textContent.replace(/^\n/, "").replace(/\s+$/, "") : "";
      const title = box.dataset.title || "Live Java Sandbox";
      const lang = box.dataset.lang || "java";
      const isSim = box.hasAttribute("data-sim");

      const starter = box.hasAttribute("data-starter");
      // Keep Main and the exercise at line 1. Java allows the package-private
      // simulation classes to follow it in the same file.
      let payload = isSim ? null : code;
      let loaded = false, populated = false;

      box.innerHTML = `
        ${isSim ? `<div class="sim-banner">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 16v-4M12 8h.01"/><circle cx="12" cy="12" r="9"/></svg>
          <span><b>PenguinSim</b> models a robot in plain Java. It uses degrees and degrees per second. The simulator follows your code in the same file.</span>
        </div>` : ""}
        <iframe class="sandbox-frame" title="${title}" loading="lazy"
          src="https://onecompiler.com/embed/${lang}?theme=dark&hideTitle=true&hideStdin=true&hideNew=true&hideNewFileOption=true&hideLanguageSelection=true&listenToEvents=true&codeChangeEvent=true"></iframe>
        <div class="sandbox-bar">
          <span class="sandbox-title grow muted">${starter ? "<b>Starter code</b> with gaps to fix before it runs." : "Edit the code and press Run."}</span>
          <button class="sandbox-link copy-btn sb-copy" type="button"><span>Copy</span></button>
          <button class="sandbox-link sb-download" type="button">Download Main.java</button>
          <a class="sandbox-link" target="_blank" rel="noopener noreferrer" href="https://onecompiler.com/${lang}">Open compiler ↗</a>
        </div>`;

      const iframe = box.querySelector(".sandbox-frame");
      const copy = box.querySelector(".sb-copy");
      const download = box.querySelector(".sb-download");
      const populate = () => {
        if (!loaded || populated || payload === null) return;
        iframe.contentWindow.postMessage(
          { eventType: "populateCode", language: lang, files: [{ name: "Main.java", content: payload }] },
          "https://onecompiler.com"
        );
      };
      iframe.addEventListener("load", () => {
        loaded = true;
        populate();
        // The embed can attach its listener after the frame load event.
        setTimeout(populate, 650);
      });
      window.addEventListener("message", (e) => {
        if (e.origin !== "https://onecompiler.com" || e.source !== iframe.contentWindow) return;
        if (e.data?.action !== "change" || payload === null) return;
        const content = e.data.files?.[0]?.content;
        if (typeof content !== "string") return;
        // Ignore the compiler's default file before it echoes our lesson.
        if (!populated && content.trim() !== payload.trim()) return;
        populated = true;
        payload = content;
      });

      if (isSim) {
        copy.disabled = download.disabled = true;
        loadSim().then((shim) => {
          if (shim) {
            payload = code + "\n\n" + shim;
            populate();
          } else {
            payload = code;
            box.querySelector(".sandbox-bar .grow").textContent =
              "Simulator unavailable. Reload to run this exercise. Download includes only the lesson.";
            populate();
          }
          copy.disabled = download.disabled = false;
        });
      }

      copy.addEventListener("click", () => copyCode(copy, payload));
      download.addEventListener("click", () => {
        const link = document.createElement("a");
        link.href = URL.createObjectURL(new Blob([payload], { type: "text/plain;charset=utf-8" }));
        link.download = "Main.java";
        link.click();
        setTimeout(() => URL.revokeObjectURL(link.href), 1000);
      });
    });
  }

  /* ===================================================== fill-in-blank = */
  // <div class="challenge" data-kind="fib"> ... <code class="fib"> ...
  //   <span class="blank" data-answer="kBrushless"></span> ... </code>
  //   <div class="challenge-actions"><button class="btn btn--sm check-btn">Check</button>
  //   <div class="feedback"></div></div></div>
  function fillBlanks() {
    $$('.challenge[data-kind="fib"]').forEach((ch) => {
      if (ch.dataset.ready) return; ch.dataset.ready = "1";
      const blanks = $$(".blank", ch);
      blanks.forEach((b) => {
        b.setAttribute("contenteditable", "true");
        b.setAttribute("spellcheck", "false");
        b.setAttribute("role", "textbox");
        b.setAttribute("aria-label", "Blank " + (blanks.indexOf(b) + 1) + " of " + blanks.length);
        if (!b.style.minWidth) b.style.minWidth = Math.max(5, (b.dataset.answer || "").split("|")[0].length + 1) + "ch";
        b.addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); ch.querySelector(".check-btn")?.click(); } });
        b.addEventListener("input", () => b.classList.remove("correct", "wrong"));
      });
      const accept = (raw, ans) => {
        const norms = (s) => s.replace(/\s+/g, "").replace(/;$/, "");
        return (ans || "").split("|").some((a) => norms(raw) === norms(a));
      };
      ch.querySelector(".check-btn")?.addEventListener("click", () => {
        let allRight = true;
        blanks.forEach((b) => {
          const ok = accept(b.textContent, b.dataset.answer);
          b.classList.toggle("correct", ok);
          b.classList.toggle("wrong", !ok);
          if (!ok) allRight = false;
        });
        const empty = blanks.find((b) => !norm(b.textContent));
        if (empty) {
          empty.focus();
          return setFeedback(ch.querySelector(".feedback"), false, blanks.length > 1 ? "Fill in every blank first." : "Fill in the blank first.");
        }
        record(ch, allRight);
        setFeedback(ch.querySelector(".feedback"), allRight,
          allRight ? (ch.dataset.win || "Perfect. That compiles!") : (ch.dataset.lose || "Not quite. Check the highlighted blanks and the hint."));
      });
      ch.querySelector(".reset-btn")?.addEventListener("click", () => {
        blanks.forEach((b) => { b.textContent = ""; b.classList.remove("correct", "wrong"); });
        const f = ch.querySelector(".feedback"); if (f) f.className = "feedback";
      });
    });
  }

  /* ===================================================== short answer == */
  // <div class="challenge" data-kind="text"> ... <input class="answer-input" data-answer="0.7|.7">
  function shortAnswers() {
    $$('.challenge[data-kind="text"]').forEach((ch) => {
      if (ch.dataset.ready) return; ch.dataset.ready = "1";
      const input = ch.querySelector(".answer-input");
      // Java output is literal (including case). Robot troubleshooting also
      // accepts short phrases, which phones often capitalize or punctuate.
      const prose = input.dataset.ci === "true" || (lesson?.startsWith("frc-") && input.dataset.ci !== "false");
      const normalize = (s) => prose
        ? norm(s).toLowerCase().replace(/[’']/g, "").replace(/, /g, " ").replace(/[.!?]+$/, "")
        : norm(s);
      const ans = (input.dataset.answer || "").split("|");
      const feedback = ch.querySelector(".feedback");
      input.autocapitalize = "off";
      input.spellcheck = false;
      const check = () => {
        const val = normalize(input.value);
        if (!val) {
          input.classList.remove("correct");
          input.classList.add("wrong");
          return setFeedback(feedback, false, "Enter an answer before checking.");
        }
        const ok = ans.some((a) => normalize(a) === val);
        record(ch, ok);
        input.classList.toggle("correct", ok); input.classList.toggle("wrong", !ok);
        const caseOnly = !prose && ans.some((a) => a.toLowerCase() === val.toLowerCase());
        const hint = caseOnly ? "Check the capitalization. Java distinguishes uppercase and lowercase letters."
          : ch.dataset.lose || "Try again, and re-read the code carefully.";
        setFeedback(feedback, ok, ok ? (ch.dataset.win || "Correct!") : hint);
        if (!ok && prose && ans.length > 1 && /[a-z]/i.test(ans[0])) {
          feedback.querySelector("span").append(" One accepted answer is “" + ans[0] + "”.");
        }
      };
      input.addEventListener("keydown", (e) => {
        if (e.key === "Enter" && !e.isComposing) { e.preventDefault(); check(); }
      });
      input.addEventListener("input", () => {
        input.classList.remove("correct", "wrong");
        feedback.className = "feedback";
      });
      ch.querySelector(".check-btn")?.addEventListener("click", check);
    });
  }

  // A first miss keeps the answer hidden, so the student gets to work it out.
  function markOptions(opts, chosen, ok, misses) {
    const reveal = ok || misses > 1;
    opts.forEach((o) => {
      o.classList.remove("correct", "wrong", "dim");
      if (o === chosen && !ok) o.classList.add("wrong");
      else if (reveal) o.classList.add(o.hasAttribute("data-correct") ? "correct" : "dim");
    });
    return ok ? "" : reveal ? " The right answer is highlighted." : " Try another answer.";
  }
  function enterChecks(box) {
    box.addEventListener("keydown", (e) => {
      if (e.key !== "Enter" || !e.target.matches(".option input")) return;
      e.preventDefault();
      box.querySelector(".check-btn")?.click();
    });
  }

  /* ===================================================== single MCQ ==== */
  // <div class="challenge" data-kind="mcq"> ... <div class="options">
  //   <label class="option" data-correct><input type="radio" name="x"> ...</label> ...
  function mcqs() {
    $$('.challenge[data-kind="mcq"]').forEach((ch) => {
      if (ch.dataset.ready) return; ch.dataset.ready = "1";
      const opts = $$(".option", ch);
      const feedback = ch.querySelector(".feedback");
      let misses = 0;
      opts.forEach((o) => o.addEventListener("change", () => {
        opts.forEach((x) => x.classList.remove("correct", "wrong", "dim"));
        feedback.className = "feedback";
      }));
      enterChecks(ch);
      ch.querySelector(".check-btn")?.addEventListener("click", () => {
        const chosen = opts.find((o) => o.querySelector("input")?.checked);
        if (!chosen) { setFeedback(ch.querySelector(".feedback"), false, "Pick an answer first."); return; }
        const ok = chosen.hasAttribute("data-correct");
        record(ch, ok);
        if (!ok) misses++;
        const expl = chosen.dataset.explain || ch.dataset[ok ? "win" : "lose"] || (ok ? "Correct!" : "Not quite.");
        setFeedback(feedback, ok, expl + markOptions(opts, chosen, ok, misses));
      });
    });
  }

  /* ===================================================== checkpoint ==== */
  // <div class="checkpoint"> ... .cp-q each with .options[data-correct]; one .cp-score; one .check-btn
  function checkpoints() {
    $$(".checkpoint").forEach((cp) => {
      if (cp.dataset.ready) return; cp.dataset.ready = "1";
      const qs = $$(".cp-q", cp);
      const misses = new Map();
      enterChecks(cp);
      $$(".option", cp).forEach((o) =>
        o.addEventListener("change", () => {
          const grp = o.closest(".options");
          $$(".option", grp).forEach((x) => x.classList.remove("correct", "wrong", "dim"));
          const f = o.closest(".cp-q").querySelector(".feedback"); if (f) f.className = "feedback";
        })
      );
      cp.querySelector(".check-btn")?.addEventListener("click", () => {
        const missing = qs.find((q) => !q.querySelector(".option input:checked"));
        if (missing) {
          const prompt = missing.querySelector(".cp-prompt");
          prompt.setAttribute("tabindex", "-1");
          prompt.focus({ preventScroll: true });
          prompt.scrollIntoView({ block: "center" });
          const note = missing.querySelector(".feedback") || missing.appendChild(document.createElement("div"));
          note.setAttribute("role", "alert");
          setFeedback(note, false, "Choose an answer here before scoring.");
          return;
        }
        let score = 0;
        qs.forEach((q) => {
          const opts = $$(".option", q);
          const chosen = opts.find((o) => o.querySelector("input")?.checked);
          const ok = chosen && chosen.hasAttribute("data-correct");
          if (ok) score++;
          if (!ok) misses.set(q, (misses.get(q) || 0) + 1);
          const hint = markOptions(opts, chosen, ok, misses.get(q));
          const fb = q.querySelector(".feedback");
          if (fb) setFeedback(fb, ok, (chosen.dataset.explain || (ok ? "Correct!" : q.dataset.lose || "Not quite.")) + hint);
        });
        if (exam) saveExam(cp.dataset.part, score);
        else record(cp, score === qs.length);
        const scoreEl = cp.querySelector(".cp-score");
        if (scoreEl) {
          scoreEl.dataset.graded = "true";
          scoreEl.textContent = `${score} / ${qs.length}`;
        }
      });
    });
  }

  /* ===================================================== drag order ==== */
  // First-Last-Invert-Play. CSS transitions (not a spring library) keep this
  // off the main thread and interruptible — a second drop retargets mid-slide.
  function flip(items, mutate) {
    if (reduceMotion()) { mutate(); return; }
    const first = new Map(items.map((el) => [el, el.getBoundingClientRect().top]));
    mutate();
    items.forEach((el) => {
      const delta = first.get(el) - el.getBoundingClientRect().top;
      if (!delta) return;
      el.style.transition = "none";
      el.style.transform = `translateY(${delta}px)`;
      requestAnimationFrame(() => {
        el.style.transition = "";        // falls back to the base .order-item transition
        el.style.transform = "";
      });
    });
  }

  function orderers() {
    $$(".order-list").forEach((list) => {
      if (list.dataset.ready) return; list.dataset.ready = "1";
      let dragged = null;
      const updateArrows = () => {
        const items = $$(".order-item", list);
        items.forEach((item, i) => {
          item.querySelector(".move-up").disabled = i === 0;
          item.querySelector(".move-down").disabled = i === items.length - 1;
          item.classList.remove("correct", "wrong");
        });
      };
      $$(".order-item", list).forEach((item) => {
        item.draggable = true;
        const name = item.textContent.trim();
        const controls = document.createElement("span");
        controls.className = "order-controls";
        for (const dir of ["up", "down"]) {
          const move = document.createElement("button");
          move.type = "button";
          move.className = "move-" + dir;
          move.setAttribute("aria-label", "Move " + name + " " + dir);
          move.innerHTML = svg(dir === "up" ? "M6 15l6-6 6 6" : "M6 9l6 6 6-6");
          move.addEventListener("click", () => {
            const up = dir === "up";
            const target = up ? item.previousElementSibling : item.nextElementSibling;
            if (!target) return;
            flip($$(".order-item", list), () => up ? target.before(item) : target.after(item));
            updateArrows();
            (move.disabled ? controls.querySelector("button:enabled") : move)?.focus();
          });
          controls.appendChild(move);
        }
        item.appendChild(controls);
        item.addEventListener("dragstart", () => { dragged = item; item.classList.add("dragging"); });
        item.addEventListener("dragend", () => { dragged = null; item.classList.remove("dragging"); $$(".order-item", list).forEach((i) => i.classList.remove("over")); });
        item.addEventListener("dragover", (e) => { e.preventDefault(); item.classList.add("over"); });
        item.addEventListener("dragleave", () => item.classList.remove("over"));
        item.addEventListener("drop", (e) => {
          e.preventDefault(); item.classList.remove("over");
          if (!dragged || dragged === item) return;
          const items = $$(".order-item", list);
          const di = items.indexOf(dragged), ti = items.indexOf(item);
          // FLIP: measure before the DOM move, invert to the old position, then
          // release — so rows slide to their new slot instead of teleporting.
          flip(items, () => { if (di < ti) item.after(dragged); else item.before(dragged); });
          updateArrows();
        });
      });
      updateArrows();
      const ch = list.closest(".challenge");
      ch?.querySelector(".check-btn")?.addEventListener("click", () => {
        const items = $$(".order-item", list);
        let ok = true;
        items.forEach((it, idx) => {
          const right = Number(it.dataset.pos) === idx + 1;
          it.classList.toggle("correct", right); it.classList.toggle("wrong", !right);
          if (!right) ok = false;
        });
        record(ch, ok);
        setFeedback(ch.querySelector(".feedback"), ok, ok ? "Right order!" : "Move the highlighted steps and try again.");
      });
    });
  }

  /* ===================================================== file tree ===== */
  // <div class="ftree"><button class="ft-row" data-depth="1" data-edit="often"
  //   data-name="RobotContainer.java" data-info="…"></button>…</div>
  // Click a file, read what it is for and whether you should be editing it.
  function fileTrees() {
    $$(".ftree").forEach((tree) => {
      if (tree.dataset.ready) return; tree.dataset.ready = "1";
      const rows = $$(".ft-row", tree);
      const panel = document.createElement("div");
      panel.className = "ft-panel";
      panel.setAttribute("role", "status");
      panel.innerHTML = `<span class="ft-hint">${tree.dataset.hint || "Click any file to see what belongs in it."}</span>`;
      tree.appendChild(panel);

      const EDIT = { often: "You edit this constantly", rarely: "You rarely edit this", never: "Never edit this",
                     folder: "A folder you will fill", copy: "Copy this to make your own" };
      rows.forEach((row) => {
        row.type = "button";
        row.style.setProperty("--ft-depth", row.dataset.depth || 0);
        row.innerHTML = `<span class="ft-name">${row.dataset.name || ""}</span>` +
          (row.dataset.edit ? `<span class="ft-badge ft-${row.dataset.edit}">${EDIT[row.dataset.edit] || ""}</span>` : "");
        row.addEventListener("click", () => {
          rows.forEach((r) => r.classList.remove("sel"));
          row.classList.add("sel");
          panel.className = "ft-panel show";
          panel.innerHTML = `<b>${row.dataset.name || ""}</b><span>${row.dataset.info || ""}</span>`;
        });
      });
    });
  }

  /* ===================================================== CAN ID map ==== */
  // <div class="canid" data-reserved="0,1"><div class="ci-row" data-device="Intake roller"
  //   data-hint="SparkMax + Neo"></div>…<button class="check-btn">…<div class="feedback">
  // Validates the rules rather than one answer key: every device numbered, no
  // duplicates, nothing on a reserved ID, everything inside 0-63.
  function canIdMaps() {
    $$(".canid").forEach((box) => {
      if (box.dataset.ready) return; box.dataset.ready = "1";
      const reserved = (box.dataset.reserved || "0,1").split(",").map((n) => Number(n.trim()));
      const rows = $$(".ci-row", box);
      const fb = box.querySelector(".feedback");

      rows.forEach((row) => {
        row.innerHTML = `
          <span class="ci-name">${row.dataset.device || ""}</span>
          <span class="ci-hint">${row.dataset.hint || ""}</span>
          <input class="ci-input" type="number" min="0" max="63" inputmode="numeric"
                 aria-label="CAN ID for ${row.dataset.device || "this device"}" />`;
        row.querySelector(".ci-input").addEventListener("input", () =>
          rows.forEach((r) => r.classList.remove("bad", "ok"))
        );
      });

      box.querySelector(".check-btn")?.addEventListener("click", () => {
        const vals = rows.map((r) => r.querySelector(".ci-input").value.trim());
        const nums = vals.map((v) => (v === "" ? null : Number(v)));
        const problems = [];
        const seen = new Map();
        rows.forEach((r, i) => {
          r.classList.remove("bad", "ok");
          const n = nums[i];
          const who = r.dataset.device;
          if (n === null || Number.isNaN(n)) { problems.push(`${who} has no ID.`); r.classList.add("bad"); return; }
          if (!Number.isInteger(n) || n < 0 || n > 63) { problems.push(`${n} is not a whole number from 0 to 63.`); r.classList.add("bad"); return; }
          if (reserved.includes(n)) { problems.push(`ID ${n} is reserved on this team.`); r.classList.add("bad"); return; }
          if (seen.has(n)) {
            problems.push(`${who} and ${seen.get(n)} both use ID ${n}.`);
            r.classList.add("bad");
            rows[vals.indexOf(String(n))]?.classList.add("bad");
            return;
          }
          seen.set(n, who);
          r.classList.add("ok");
        });
        record(box, !problems.length);
        if (problems.length) setFeedback(fb, false, problems.slice(0, 3).join(" "));
        else setFeedback(fb, true, box.dataset.win || "Every device has a unique, non-reserved ID. That map will work.");
      });

      box.querySelector(".reset-btn")?.addEventListener("click", () => {
        rows.forEach((r) => { r.querySelector(".ci-input").value = ""; r.classList.remove("bad", "ok"); });
        if (fb) fb.className = "feedback";
      });
    });
  }

  /* ===================================================== checklist ===== */
  // A named checklist keeps its ticks wherever the course uses that key.
  function checklists() {
    const progress = window.Progress;
    if (!progress) return;
    $$(".checklist").forEach((list) => {
      if (list.dataset.ready) return;
      list.dataset.ready = "1";
      const key = list.dataset.key || document.body.dataset.lesson || "x";
      const items = $$("li", list);
      const bar = list.parentElement?.querySelector(".cl-count");

      const paint = items.map((li, step) => {
        li.classList.add("cl-item");
        const box = document.createElement("button");
        box.type = "button";
        box.className = "cl-box";
        box.setAttribute("aria-label", "Mark step " + (step + 1));
        li.prepend(box);
        box.addEventListener("click", () => progress.setChecklistStep(key, step, !progress.checklistDone(key, step)));
        return () => {
          const done = progress.checklistDone(key, step);
          li.classList.toggle("checked", done);
          box.setAttribute("aria-pressed", String(done));
          return done;
        };
      });
      const sync = () => {
        const done = paint.map((update) => update()).filter(Boolean).length;
        if (bar) bar.textContent = `${done} / ${items.length} done`;
      };
      progress.onChange(sync);
      sync();
    });
  }

  /* ================================================ driver station ===== */
  // A mock Driver Station bar that runs triage scenarios. Declarative:
  //   <div class="dspanel">
  //     <div class="ds-case" data-comms="green" data-code="red" data-joy="green"
  //          data-enabled="false" data-mode="Teleoperated" data-console="…"
  //          data-answer="code" data-explain="…">the situation</div>
  //   </div>
  // The student reads the lights and says where the problem is. This is the
  // skill the lesson is actually for: triage before you open your code.
  const DS_CHOICES = [
    ["network", "The network"],
    ["code", "Your robot code"],
    ["joystick", "The controller"],
    ["disabled", "The robot is disabled"],
    ["nothing", "Nothing. This is healthy"],
  ];
  function driverStations() {
    $$(".dspanel").forEach((dp) => {
      if (dp.dataset.ready) return; dp.dataset.ready = "1";
      const cases = $$(".ds-case", dp).map((el) => ({ ...el.dataset, text: el.innerHTML }));
      if (!cases.length) return;
      $$(".ds-case", dp).forEach((el) => el.remove());
      let at = 0;

      const led = (state, label) =>
        `<div class="ds-led ${state === "green" ? "on" : "off"}"><i></i><span>${label}</span></div>`;

      dp.innerHTML = `
        <div class="ds-bar">
          <div class="ds-leds"></div>
          <div class="ds-ops">
            <div class="ds-mode"><span class="ds-cap">Mode</span><b class="ds-mode-v"></b></div>
            <div class="ds-state"><span class="ds-cap">Robot</span><b class="ds-state-v"></b></div>
          </div>
        </div>
        <div class="ds-console"><span class="ds-cap">Console</span><pre></pre></div>
        <div class="ds-quiz">
          <p class="ds-situation"></p>
          <div class="ds-choices">${DS_CHOICES.map(
            (c) => `<button type="button" class="ds-choice" data-v="${c[0]}">${c[1]}</button>`
          ).join("")}</div>
          <div class="feedback"></div>
          <div class="ds-nav"><span class="ds-pos"></span><button type="button" class="btn btn--sm btn--ghost ds-next">Next situation</button></div>
        </div>`;

      const fb = dp.querySelector(".feedback");
      function render() {
        const c = cases[at];
        dp.querySelector(".ds-leds").innerHTML =
          led(c.comms, "Communications") + led(c.code, "Robot Code") + led(c.joy, "Gamepads");
        dp.querySelector(".ds-mode-v").textContent = c.mode || "Teleoperated";
        const en = c.enabled === "true";
        const sv = dp.querySelector(".ds-state-v");
        sv.textContent = en ? "Enabled" : "Disabled";
        sv.className = "ds-state-v " + (en ? "en" : "dis");
        dp.querySelector(".ds-console pre").textContent = c.console || "(no messages)";
        dp.querySelector(".ds-situation").innerHTML = c.text || "";
        dp.querySelector(".ds-pos").textContent = `Situation ${at + 1} of ${cases.length}`;
        $$(".ds-choice", dp).forEach((b) => b.classList.remove("picked", "right", "wrong"));
        fb.className = "feedback";
      }

      $$(".ds-choice", dp).forEach((b) => {
        b.addEventListener("click", () => {
          const c = cases[at];
          const ok = b.dataset.v === c.answer;
          $$(".ds-choice", dp).forEach((x) => x.classList.remove("picked", "right", "wrong"));
          b.classList.add(ok ? "right" : "wrong");
          record(dp, ok, at);
          setFeedback(fb, ok, ok ? (c.explain || "Correct.") : "Try again. Check the lights and the robot state.");
        });
      });
      dp.addEventListener("practice-jump", (e) => { at = e.detail; render(); });
      dp.querySelector(".ds-next").addEventListener("click", () => {
        at = (at + 1) % cases.length;
        render();
      });
      render();
    });
  }

  /* ===================================================== match pairs === */
  // <div class="challenge" data-kind="match"> ... <div class="match">
  //   <div class="match-col"><button class="match-item" data-match="rev">Neo</button>…</div>
  //   <div class="match-col"><button class="match-item" data-key="rev">REV docs</button>…</div>
  // Several left items may share one right key (two REV devices, one manual),
  // so right items never lock -- only left items do.
  function matchers() {
    $$('.challenge[data-kind="match"]').forEach((ch) => {
      if (ch.dataset.ready) return; ch.dataset.ready = "1";
      const lefts = $$(".match-item[data-match]", ch);
      const rights = $$(".match-item[data-key]", ch);
      const fb = ch.querySelector(".feedback");
      let picked = null;

      const clearPick = () => { lefts.forEach((l) => l.classList.remove("picked")); picked = null; };
      const remaining = () => lefts.filter((l) => !l.classList.contains("locked")).length;

      lefts.forEach((l) => {
        l.type = "button";
        l.addEventListener("click", () => {
          if (l.classList.contains("locked")) return;
          const was = l.classList.contains("picked");
          clearPick();
          if (!was) { l.classList.add("picked"); picked = l; }
        });
      });

      rights.forEach((r) => {
        r.type = "button";
        r.addEventListener("click", () => {
          if (!picked) { setFeedback(fb, false, "Pick something on the left first."); return; }
          const left = picked;
          if (left.dataset.match === r.dataset.key) {
            left.classList.add("locked");
            left.classList.remove("picked");
            r.classList.add("hit");
            setTimeout(() => r.classList.remove("hit"), 500);
            picked = null;
            if (!remaining()) {
              record(ch, true);
              setFeedback(fb, true, ch.dataset.win || "All matched.");
            }
            else if (fb) fb.className = "feedback";
          } else {
            left.classList.add("miss"); r.classList.add("miss");
            setTimeout(() => { left.classList.remove("miss"); r.classList.remove("miss"); }, 450);
            clearPick();
            react(ch, false, lesson ? Number(ch.dataset.step) : undefined);
            setFeedback(fb, false, ch.dataset.lose || "Not that one. Try again.");
          }
        });
      });

      ch.querySelector(".reset-btn")?.addEventListener("click", () => {
        lefts.forEach((l) => l.classList.remove("locked", "picked", "miss"));
        rights.forEach((r) => r.classList.remove("hit", "miss"));
        picked = null;
        if (fb) fb.className = "feedback";
      });
    });
  }

  /* ===================================================== signal path === */
  // Unit 1's hardware interactive. Declarative markup only:
  //   <div class="sigpath">
  //     <div class="sp-chain">
  //       <div class="sp-node" data-info="...">…</div>
  //       <button class="sp-wire" data-label="CAN" data-symptom="…"></button>
  //       …
  //     </div>
  //   </div>
  // Clicking a node explains it. Clicking a wire cuts it, and everything
  // downstream of the cut goes dark -- which is the whole lesson: a break is
  // diagnosed by what still answers, not by re-reading your code.
  function signalPaths() {
    $$(".sigpath").forEach((sp) => {
      if (sp.dataset.ready) return; sp.dataset.ready = "1";
      const chain = sp.querySelector(".sp-chain");
      if (!chain) return;
      const parts = Array.from(chain.children);
      const nodes = $$(".sp-node", chain);
      const wires = $$(".sp-wire", chain);

      const panel = document.createElement("div");
      panel.className = "sp-panel";
      panel.setAttribute("role", "status");
      const bar = document.createElement("div");
      bar.className = "sp-actions";
      const reset = document.createElement("button");
      reset.type = "button";
      reset.className = "btn btn--sm btn--ghost sp-reset";
      reset.textContent = "Repair all";
      bar.appendChild(reset);
      sp.appendChild(panel);
      sp.appendChild(bar);

      const hint = sp.dataset.hint || "Click any part to see what it does. Click a wire to cut it.";
      const say = (title, body, bad) => {
        panel.className = "sp-panel show" + (bad ? " bad" : "");
        panel.innerHTML = `<b>${title}</b><span>${body}</span>`;
      };
      const idle = () => { panel.className = "sp-panel"; panel.innerHTML = `<span class="sp-hint">${hint}</span>`; };

      // Everything after a cut wire stops answering the Systemcore.
      function applyDamage() {
        let dead = false;
        parts.forEach((el) => {
          if (el.classList.contains("sp-wire")) {
            if (el.classList.contains("cut")) dead = true;
            el.classList.toggle("dead", dead && !el.classList.contains("cut"));
          } else {
            el.classList.toggle("dead", dead);
          }
        });
      }

      nodes.forEach((n) => {
        n.tabIndex = 0;
        const fire = () => {
          const name = n.querySelector(".sp-name")?.textContent || "This part";
          if (n.classList.contains("dead")) {
            say(name, "This device is downstream of your cut, so the Systemcore cannot reach it. Repair the wire to bring it back.", true);
          } else {
            say(name, n.dataset.info || "", false);
          }
        };
        n.addEventListener("click", fire);
        n.addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); fire(); } });
      });

      wires.forEach((w) => {
        w.type = "button";
        w.addEventListener("click", () => {
          const cut = !w.classList.contains("cut");
          wires.forEach((x) => x.classList.remove("cut"));
          if (cut) w.classList.add("cut");
          applyDamage();
          if (cut) say("Break: " + (w.dataset.label || "this link"), w.dataset.symptom || "", true);
          else idle();
        });
      });

      reset.addEventListener("click", () => {
        wires.forEach((x) => x.classList.remove("cut"));
        applyDamage();
        idle();
      });

      idle();
    });
  }

  /* ===================================================== mark complete = */
  function examResults() {
    if (!exam) return;
    const summary = document.querySelector("[data-exam-summary]");
    const finish = document.querySelector("[data-exam-finish]");
    const sections = $$(".checkpoint");
    const coding = $$(".challenge");
    sections.forEach((cp, i) => { cp.dataset.part = "s" + (i + 1); });
    coding.forEach((ch, i) => {
      ch.dataset.part = "q" + (21 + i);
      ch.id ||= ch.dataset.part;
      const mark = document.createElement("span");
      mark.className = "saved-mark";
      ch.querySelector(".challenge-head").appendChild(mark);
    });
    const labels = exam === "java"
      ? ["Basics", "Methods", "Arrays", "Objects", "Code"]
      : ["Hardware", "Control", "Commands", "Driving", "Code"];
    summary.className = "exam-summary";
    summary.innerHTML = `
      <div class="result-head"><strong>Personal best</strong><span role="status"></span></div>
      <nav aria-label="Exam sections">${labels.map((label, i) =>
        `<a href="#s${i + 1}"><span>${label}</span><b></b></a>`).join("")}</nav>
      <p>We save your best score for each section and each coding question. When you sign in, team moderators can see your scores. Your answers stay on this page.</p>`;
    finish.className = "exam-finish";
    finish.setAttribute("role", "status");
    const sync = () => {
      const r = progress.exam(exam);
      summary.querySelector("[role=status]").textContent = r.attempted
        ? `${r.score} correct, ${r.attempted} of 25 graded` : "0 of 25 graded";
      $$("nav a", summary).forEach((a, i) => {
        const n = r.sections[i];
        a.classList.toggle("has-score", n !== null);
        a.querySelector("b").textContent = n === null ? "— / 5" : n + " / 5";
        if (sections[i]) {
          const score = sections[i].querySelector(".cp-score");
          if (!score.dataset.graded) score.textContent = n === null ? "— / 5" : "Best " + n + " / 5";
        }
      });
      coding.forEach((ch, i) => {
        const n = r.coding[i];
        const mark = ch.querySelector(".saved-mark");
        mark.textContent = n === null ? "" : n ? "Solved" : "Try again";
        mark.classList.toggle("is-retry", n === 0);
      });
      const pending = r.next === 5 ? coding[r.coding.indexOf(null)].id : "s" + r.next;
      const url = window.PEurl;
      const next = exam === "java" ? "/lessons/frc/what-programmers-do.html" : "/dashboard.html";
      finish.innerHTML = r.complete
        ? `<strong>Personal best: ${r.score} / 25</strong><a class="btn btn--primary" href="${url(next)}">${exam === "java" ? "Start Phase 2" : "View dashboard"} ${svg(I.chevron)}</a>`
        : `<strong>${r.attempted} of 25 graded</strong><a class="btn btn--ghost" href="#${pending}">Continue section ${r.next} ${svg(I.chevron)}</a>`;
    };
    progress.onChange(sync);
    sync();
  }

  function practiceTracker(btn) {
    const panel = btn.closest(".mark-complete");
    const copy = panel.querySelector(".mc-text");
    const head = document.createElement("button");
    head.className = "meta-item practice-jump";
    head.type = "button";
    document.querySelector(".lesson-meta")?.appendChild(head);
    const bar = document.createElement("div");
    bar.className = "practice-gate";
    bar.innerHTML = '<b role="status"></b><span>Get each exercise and checkpoint right to finish.</span>';
    const jump = document.createElement("button");
    jump.type = "button";
    jump.className = "btn btn--primary practice-next";
    jump.innerHTML = `Next exercise ${svg(I.chevron)}`;
    copy.before(bar);
    btn.after(jump);
    const missing = () => tasks.findIndex((_, i) => !progress.checklistDone(practice, i));
    const go = () => {
      const task = btn.disabled ? tasks[missing()] : null;
      const el = task?.el || panel;
      if (task) el.dispatchEvent(new CustomEvent("practice-jump", { detail: task.offset }));
      el.setAttribute("tabindex", "-1");
      el.focus({ preventScroll: true });
      el.scrollIntoView({ block: "start", behavior: reduceMotion() ? "instant" : "smooth" });
    };
    head.addEventListener("click", go);
    jump.addEventListener("click", go);
    const marks = new Map();
    for (const { el } of tasks) {
      const parent = el.querySelector(".challenge-head, .checkpoint-head, .ds-nav, .challenge-actions");
      if (!parent || marks.has(el)) continue;
      const mark = document.createElement("span");
      mark.className = "saved-mark";
      parent.appendChild(mark);
      marks.set(el, mark);
    }
    const updateBar = runBar(panel, go, btn);
    return () => {
      // Pre-existing completions remain valid even if they predate graded practice.
      const cleared = window.PErewards.hasEarned(lesson);
      const passed = tasks.map((_, i) => progress.checklistDone(practice, i));
      const count = passed.filter(Boolean).length;
      const locked = !cleared && count < tasks.length;
      const label = cleared && count < tasks.length ? "Prior completion" : `${count}/${tasks.length} exercises`;
      head.innerHTML = svg(locked ? I.exam : I.check) + label;
      head.setAttribute("aria-label", label + (locked ? ", jump to next exercise" : ", jump to completion"));
      bar.querySelector("b").textContent = label + " complete";
      bar.hidden = jump.hidden = !locked;
      copy.hidden = btn.hidden = btn.disabled = locked;
      for (const [el, mark] of marks) {
        const steps = passed.filter((_, i) => tasks[i].el === el);
        mark.textContent = steps.every(Boolean) ? "Solved" : steps.length > 1 ? steps.filter(Boolean).length + "/" + steps.length : "";
      }
      updateBar(passed, locked);
    };
  }

  // Follows the student down the lesson, and turns into the finish button once
  // every exercise is right. It leaves when the real one is on screen.
  function runBar(panel, go, btn) {
    const dock = document.createElement("div");
    dock.className = "run-dock";
    dock.innerHTML = `<div class="run-bar" role="group" aria-label="Lesson progress" inert>
      <ol class="run-steps" aria-hidden="true">${tasks.map(() => "<li></li>").join("")}</ol>
      <span class="run-label"></span>
      <span class="run-streak" aria-live="polite"></span>
      <button type="button" class="btn btn--sm"></button>
    </div>`;
    panel.before(dock);
    const bar = dock.firstElementChild;
    const [label, streak, action] = bar.querySelectorAll(".run-label, .run-streak, button");
    const steps = $$("li", bar);
    let started = false, atEnd = false, ready = false;
    const show = () => {
      const on = !!tasks.length && started && !atEnd && !progress.isDone(lesson);
      bar.classList.toggle("is-on", on);
      bar.inert = !on;
    };
    action.addEventListener("click", () => ready ? btn.click() : go());
    visit.onChange = () => {
      streak.textContent = visit.run > 1 ? `${visit.run} in a row` : "";
    };
    if ("IntersectionObserver" in window) {
      new IntersectionObserver(([e]) => { atEnd = e.isIntersecting; show(); }).observe(panel);
      // Wait for the first exercise. Before that the student is only reading.
      const first = tasks[0]?.el;
      // The huge top margin counts "already scrolled past" too, so jumping down
      // the page with a link or the End key still brings the bar in.
      if (first) new IntersectionObserver(([e]) => {
        started ||= e.isIntersecting;
        show();
      }, { rootMargin: "1000000px 0px 0px 0px" }).observe(first);
    }
    return (passed, locked) => {
      const count = passed.filter(Boolean).length;
      passed.forEach((ok, i) => steps[i].classList.toggle("is-done", ok));
      label.textContent = locked ? `${count} of ${tasks.length}` : "All exercises done";
      action.textContent = locked ? "Next exercise" : "Finish lesson";
      action.classList.toggle("btn--ghost", locked);
      ready = !locked;
      show();
    };
  }

  /* ===================================================== finish screen = */
  function finishScreen(id) {
    const C = window.COURSE, rewards = window.PErewards, url = window.PEurl, esc = window.PEesc;
    const here = C.find(id);
    const state = rewards.snapshot();
    const all = C.readyList();
    const doneIn = (key) => all.filter((l) => l[key] === here[key]).every((l) => progress.isDone(l.id));
    const phase = C.tracks.find((t) => t.id === here.trackId);
    const title = doneIn("trackId") ? `${phase.tag} complete` : doneIn("unitId") ? `Unit ${here.unitNum} complete` : "Lesson complete";
    const big = title !== "Lesson complete";

    const stats = [];
    if (visit.tries.size) stats.push(["Right first try", `${visit.firstTry} of ${visit.tries.size}`]);
    if (visit.best > 1) stats.push(["Best run", `${visit.best} in a row`]);
    const days = progress.streak();
    if (days > 1) stats.push(["Streak", `${days} days`]);
    stats.push(["Credits", `+${rewards.perLesson}`]);

    const pack = rewards.affordable(state);
    const nextCard = rewards.milestones.find((n) => n > state.count);
    const link = (href, icon, text, go) => `<a class="finish-reward" href="${url(href)}">${svg(icon)}<span>${text}</span><b>${go}</b></a>`;
    const reward = rewards.milestones.includes(state.count)
      ? link(`/rewards.html#milestone-${state.count}`, I.cards, `You earned the ${state.count}-lesson card`, "See it")
      : pack ? link("/rewards.html", I.cards, `${state.balance} credits, enough for a ${pack.name} pack`, "Open packs")
      : nextCard ? `<p class="finish-note">${nextCard - state.count} more ${nextCard - state.count === 1 ? "lesson" : "lessons"} to your next milestone card.</p>` : "";

    const next = document.querySelector(".lesson-nav a.next[href]");
    const dialog = document.createElement("dialog");
    dialog.className = "finish";
    dialog.setAttribute("aria-labelledby", "finish-title");
    dialog.innerHTML = `
      <div class="finish-mark">${svg(I.check)}</div>
      <h2 id="finish-title">${title}</h2>
      <p class="finish-sub">${esc(big ? (doneIn("trackId") ? phase.label : here.unitTitle) : here.t)}</p>
      <dl class="finish-stats">${stats.map(([k, v]) => `<div><dt>${k}</dt><dd>${v}</dd></div>`).join("")}</dl>
      ${reward}
      <div class="finish-actions">
        <button type="button" class="btn btn--ghost">Stay here</button>
        <a class="btn btn--primary" autofocus href="${next ? next.href : url("/dashboard.html")}">${next ? "Next" : "Dashboard"} ${svg(I.chevron)}</a>
      </div>
      ${next ? `<p class="finish-next">Up next: ${esc(next.querySelector(".ln-title").textContent)}</p>` : ""}`;
    document.body.append(dialog);
    dialog.addEventListener("close", () => dialog.remove());
    dialog.addEventListener("click", (e) => {
      if (e.target === dialog || e.target.closest("button")) dialog.close();
    });
    dialog.showModal();
    feel.sound("finish");
    feel.confetti(big ? 180 : 90);
  }

  function markComplete() {
    const id = document.body.dataset.lesson;
    const progress = window.Progress;
    if (!id || !progress) return;
    $$(".complete-btn").forEach((btn) => {
      const rewards = window.PErewards;
      const updateGate = practiceTracker(btn);
      const reward = document.createElement("div");
      reward.className = "lesson-reward";
      reward.setAttribute("role", "status");
      const icon = window.PEsvg(window.PEicons.credit, "credit-icon");
      const shop = window.PEurl("/rewards.html");
      btn.closest(".mark-complete").querySelector(".mc-text").appendChild(reward);
      const sync = () => {
        updateGate();
        const done = progress.isDone(id);
        reward.innerHTML = rewards.hasEarned(id)
          ? `${icon} ${rewards.perLesson} credits earned <a href="${shop}">View packs →</a>`
          : `${icon} ${rewards.perLesson} credits on first completion`;
        btn.classList.toggle("done", done);
        btn.setAttribute("aria-pressed", String(done));
        btn.querySelector("span").textContent = done ? "Completed" : "Mark as complete";
      };
      btn.addEventListener("click", () => {
        if (btn.disabled) return;
        const first = !rewards.hasEarned(id);
        const completed = progress.toggle(id);
        const count = first && completed ? rewards.snapshot().count : 0;
        if (rewards.milestones.includes(count)) {
          reward.innerHTML = `${icon} +${rewards.perLesson} credits <a href="${shop}#milestone-${count}">View new card →</a>`;
        }
        // Only animate clicks, so returning to a finished lesson stays calm.
        if (completed && !reduceMotion()) {
          btn.classList.remove("just-done");
          void btn.offsetWidth;                 // restart the animation on re-complete
          btn.classList.add("just-done");
        }
        if (first && completed) finishScreen(id);
      });
      btn.addEventListener("animationend", () => btn.classList.remove("just-done"));
      progress.onChange(sync);
      sync();
    });
  }

  /* ===================================================== init =========== */
  function init() {
    indexTasks(); examResults();
    $$(".feedback").forEach((feedback) => feedback.setAttribute("role", "status"));
    highlight(); copyButtons(); sandboxes();
    fillBlanks(); shortAnswers(); mcqs(); checkpoints(); orderers();
    matchers(); signalPaths(); checklists(); driverStations(); canIdMaps(); fileTrees(); markComplete();
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
  else init();
})();
