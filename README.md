# Penguin Empire 2551 · Code Academy

Team 2551’s programming course has **64 lessons, 2 exams and 4 reference pages**.
Students can practice as guests or sign in to sync progress between computers.

[Published site](https://hamzalovescoding.github.io/penguin-empire-code-academy/) ·
[Curriculum manifest](site/assets/js/course.js) · [2027 beta notes](site/reference/docs.html#season-2027)

This README describes the local source. GitHub Pages updates separately when the
Pages workflow runs on `main`.

---

## The curriculum

**Phase 1 · Java & Object-Oriented Programming** — 33 lessons in 6 units, no robot needed. Starts at
"what even is a variable" and ends with interfaces, polymorphism, and a multi-stage capstone
project. This exists because most FRC programming tutorials assume Java you don't have.

| Unit | |
|---|---|
| J1 | Getting Started — first program, variables, operators, strings, reading errors |
| J2 | Logic & Flow — booleans, if/else, switch, loops, nested loops |
| J3 | Methods — parameters, return values, scope, overloading |
| J4 | Data Structures — arrays, 2D arrays, ArrayList, exceptions & null |
| J5 | Object-Oriented Programming — classes, fields, encapsulation, inheritance, interfaces, enums, lambdas |
| J6 | Capstone — a four-stage project built up across the whole phase |

**Phase 2 · FRC Robot Programming** covers 31 lessons in 13 units. It starts with
Systemcore, the radio and CAN. Students build up to motor control, encoders, PID,
commands, swerve, vision, autonomous routines and competition troubleshooting.

The current examples use Java 25, WPILib `2027.1-1.0-beta`, Commands v2 and REVLib
`2027.0.0-beta-1`. The example controller uses bus S0. The [season guide](site/reference/docs.html#season-2027)
links to the release notes and lists what to recheck when the final game manual,
field layout, official images and vendor libraries arrive. Hardware exercises
require mentor supervision and settings specific to your robot.

---

## How the course works

- **Java editors.** OneCompiler runs a single Java file per editor. Copy and
  Download use the latest file reported by that editor. Do not put credentials
  in a third-party editor. Save edits before leaving the page or signing out.
- **PenguinSim.** [The simulation](site/assets/js/sim/README.md) follows each
  FRC exercise in the same file. It provides small stand-ins for SparkMax,
  sensors, PID and command scheduling. Its encoder uses degrees and degrees per
  second. Real REV encoder defaults are rotations and RPM.
- **Practice.** A lesson unlocks completion after each graded challenge and
  checkpoint has been solved. A checkpoint needs every answer correct in one
  attempt. The CAN map and all five Driver Station scenarios count too. The
  course remembers solved tasks and honors earlier lesson completions.
  Exploratory diagrams, hardware checklists and editor runs stay optional.
- **Exams.** Each phase closes with four five-question sections and five coding
  prompts. Each section keeps its best score. The coding prompts keep their
  individual best results. A zero counts as attempted. An unanswered part
  stays blank. All 25 questions must be graded to finish, with no minimum score.
  Completing every lesson in a phase makes its exam the next activity. Students
  can still browse ahead. Lesson percentages exclude the exams.
- **Progress.** Grading happens in the browser. Scores are practice records,
  unsuitable for proctored assessment. Only completion markers and scores sync.
  The site does not save answer text in the progress table.
- **[Rewards](site/rewards.html)** — the first completion of each lesson earns 10 credits.
  Six packs of FRC parts each give one random piece per open. Each pack lists its
  pieces and their chances, and never repeats a piece. There are 24
  pack cards to find and eight more to unlock at 3, 6, 12, 20, 30, 40, 50 and
  64 lessons. Each card explains the part’s role.
  The collection supports search, filters, sorting and saved cards. The milestone
  path links to the next lesson that will earn credit.
- **[Quick review](site/play.html).** Ten questions drawn from finished lessons, with
  a speed bonus. Missed questions come back in later rounds. It reads the questions
  from the lesson pages, so editing a lesson updates it. The best score and missed
  questions stay in the browser. Rounds pay no credits, because the lessons already
  pay exactly what the full card set costs. A prompt that only makes sense beside its
  lesson is skipped by `NEEDS_LESSON` in `play.js`.
- **Feedback.** A first wrong choice gets a hint and another try. The second shows the
  answer. Sounds are synthesized in `feel.js` and have a mute button. Motion and
  confetti follow the system’s reduced-motion setting.

## QA

The site uses plain HTML, CSS and JavaScript. The course manifest drives the
sidebar, curriculum, dashboard, exams and navigation. Node runs local tools
and packages the files for GitHub Pages.

With Node 22+ and Chrome installed, run the full browser suite from the repository root.

```bash
npm ci
npm test
```

Set `CHROME` to your Chrome or Chromium executable if it is outside the default
macOS installation. The test runner rebuilds `_site/` **without account settings**,
serves it on a temporary loopback port under the repository path and closes
the server when finished. It uses isolated browser profiles. The account test
intercepts authentication and password reset calls. The network audit also
checks the site’s external scripts and fonts.

For a running dev server, optionally set `BASE` and run individual checks.

```bash
node audit.mjs             # pages, section links, console, widgets and 390px layout
node smoke.mjs             # exercise grading and the gate on every lesson
node progress-smoke.mjs    # account UI, exam retries, keyboard navigation and moderator CSV
node rewards-smoke.mjs     # packs, credits, filters, restored cards and layouts
node feel-smoke.mjs        # retries, lesson bar, finish screen, sound and Quick review
```

The password-reset handler has a separate Deno test that stubs the admin calls.

```bash
deno test --no-lock --node-modules-dir=none --allow-env supabase/functions/reset-password/index.test.ts
```

## Running it locally

The local server only needs [Node.js](https://nodejs.org).

```bash
node serve.mjs    # → http://localhost:4321
```

There is nothing to build. To deploy to a host that serves from the domain root, upload the
contents of `site/` as-is.

`site/` is written with root-absolute URLs. GitHub Pages project sites serve from `/<repo>/`,
so [build-pages.mjs](build-pages.mjs) rebuilds the tree into `_site/` with a base path baked
in, and [the Pages workflow](.github/workflows/pages.yml) runs it on every push to `main`:

```bash
node build-pages.mjs /penguin-empire-code-academy
```

### Accounts

Guest progress is stored in this browser. Signing in merges it with the student’s
account. Sign out on shared laptops to clear the local copy. Check the sync
indicator before signing out, especially after working offline.

For a new Supabase project, use the following setup.

1. Apply [the progress migration](supabase/migrations/20261208000000_progress.sql)
   and [the moderator migration](supabase/migrations/20261210000000_moderators.sql)
   in timestamp order. Row-level security keeps writes scoped to the signed-in user.
2. Turn off email confirmation in Supabase Auth. Usernames map to reserved,
   undeliverable addresses of the form `name@students.pe2551.invalid`.
3. For a local preview, supply `SITE_SUPABASE_URL` and `SITE_SUPABASE_ANON_KEY`
   using the names in [.env.example](.env.example). For Pages, the workflow
   reads the same two GitHub Actions variables. Only a public publishable or
   anonymous key belongs in the site. Both settings are optional in guest mode.

```bash
node --env-file=.env.local serve.mjs
```

**Moderators** use [the moderator page](site/moderator/index.html) with an
existing account. The moderator migration documents how the project owner
assigns the role. The database controls roster access. Moderators can inspect
lessons, checklists and exam results by section, and export CSV. A student
cannot grant themselves access through the interface.

**Username recovery** requires both the [recovery migration](supabase/migrations/20261229000000_account_recovery.sql)
and the [reset-password Edge Function](supabase/functions/reset-password/index.ts).
Publishing static files alone cannot install either. Apply the migration
before deploying the function to the same project. Keep its admin key in the
Edge runtime. [The function configuration](supabase/config.toml) permits a
signed-out request because the endpoint checks a single-use code.
Once both are installed, set `SITE_ACCOUNT_RECOVERY=true` in the local
environment or in GitHub Actions variables and rebuild. Until then, the
sign-in dialog directs students to a programming lead for password resets.

After confirming the current password, students can save a code from the
account menu. Only its digest is stored. Codes expire after one year. Issuing
a new code, changing the password or using the code invalidates the old one.
If recovery is unavailable or a student has no code, a project administrator
must verify the student’s identity and reset the password in Supabase Auth.

**Storage format** uses `check:practice.<lesson-id>:<step>` for solved activities,
`check:exam.<track>.s1:<score>` through `s4` for quiz scores and
`check:exam.<track>.q21:<0-or-1>` through `q25` for coding questions. The best
recorded score wins when merging devices. Keep lesson IDs, order of graded
tasks, section order and prompt numbers stable to preserve previous work.
These records share the existing progress table and require no extra columns.

---

### Reward storage

The wallet counts completed lessons, including old progress. Undoing a completion
keeps its credit via a permanent `check:credited.<lesson-id>:0` tick. Each card
drawn from a pack uses one `check:pack-cards:<card-id>` tick. These share the existing progress sync
and stay separate from lesson counts. Keep card IDs and prices stable in
`site/assets/js/site.js`. If two offline purchases exceed the balance when merged,
the shop funds them in card order and unlocks reserved pieces as more credits arrive.

A pack holds two Commons (35% each), an Uncommon (20%) and a Rare (10%). Cards already
drawn drop out and the rest share the chance. Opening every pack four times costs 640
credits, exactly what all 64 lessons pay, so everyone can finish the collection.

Saving a card uses `check:saved-cards:<card-id>` and works on locked cards too.
Keep the card IDs stable when extending the catalog. The draw is saved
before the animation runs. Skip and replay only change the presentation.
With reduced motion enabled, students see the card immediately.

Like the lesson checkmarks, these collectibles are self-reported and have no
cash value. Card art and descriptions live in `site/assets/img/cards-*.webp`
and `site/assets/js/rewards.js`.

---

## Layout

```
site/                           ← public pages plus the local-only hero-lab.html
  index.html                    ← landing page
  dashboard.html                ← student progress, activity and exams
  syllabus.html                 ← full curriculum, rendered from the manifest
  exam/  reference/             ← phase exams and reference pages
  moderator/                    ← team progress and CSV export
  rewards.html                  ← pack shop, card collection and milestones
  play.html                     ← Quick review rounds
  404.html                      ← shown by GitHub Pages for a missing address
  lessons/java/*.html           ← Phase 1
  lessons/frc/*.html            ← Phase 2
  assets/vendor/                ← highlight.js 11.9.0, unmodified
  assets/css/  brand.css        ← design tokens, colors, fonts, buttons
               layout.css       ← header / sidebar / footer shell
               lesson.css       ← reading view + every interactive widget
               pages.css        ← landing + syllabus
               hero.css         ← landing hero
  assets/js/   course.js        ← THE CURRICULUM MANIFEST (single source of truth)
               site.js          ← header/sidebar/footer, progress tracking
               account.js       ← sign-in, sync and account recovery
               widgets.js       ← interactive grading and editors
               rewards.js       ← card collection, milestones and packs
               play.js          ← Quick review questions, scoring and results
               feel.js          ← sounds, confetti and the mute button
               sim/             ← PenguinSim fake-WPILib shim
content/                        ← authoring material (not deployed)
  source/                       ← extracted text of 2551's onboarding curriculum
  specs/                        ← one spec per lesson, written before the page
  research/                     ← verified notes on hardware + PID behavior
serve.mjs  audit.mjs  smoke.mjs  shot.mjs  inspect.mjs   ← dev tooling
build-pages.mjs                 ← sub-path build for GitHub Pages
```

### The course manifest (`site/assets/js/course.js`)

This one file defines every track, unit, and lesson. **To add a lesson:** add it to the
manifest, then set `ready: true` with an `href` once the page exists.

```js
{ id: "j-variables", t: "Variables & Data Types",
  ready: true, href: "/lessons/java/variables.html", dur: "20 min" }
```

---

## Adding a new lesson page

1. Write the spec in `content/specs/` first — it's what keeps the technical claims honest.
2. Copy an existing lesson (e.g. [first-program.html](site/lessons/java/first-program.html)).
3. Set `<body data-page="lesson" data-lesson="THE-ID-FROM-THE-MANIFEST">`.
4. Build the content out of the blocks below.
5. Flip that lesson to `ready: true` in `course.js`.
6. Run `npm test` and check the new lesson in both color themes.

### Interactive building blocks

Just write the HTML; `widgets.js` finds and wires it up.

| Block | What it is |
|-------|-----------|
| `<div class="sandbox" data-compiler>` + `<script type="text/x-java" class="sb-src">` | **Live Java compiler** (runs real code via OneCompiler) |
| `<div class="sandbox" data-compiler data-sim>` | Same, with **PenguinSim** appended so robot-shaped code runs |
| `<div class="challenge" data-kind="fib">` with `<span class="blank" data-answer="...">` | Fill-in-the-blank code |
| `<div class="challenge" data-kind="text">` with `<input class="answer-input" data-answer="a\|b">` | Predict-the-output / short answer |
| `<div class="challenge" data-kind="mcq">` with `<label class="option" data-correct>` | Multiple choice |
| `<div class="challenge" data-kind="match">` with `.match-item[data-match]` / `[data-key]` | Match pairs (several left items may share one right key) |
| `<div class="checkpoint">` with several `.cp-q` | Scored end-of-lesson quiz |
| `<div class="sigpath">` with `.sp-node` / `.sp-wire` | **Signal path** — click a part to explain it, cut a wire and downstream goes dark |
| `<div class="dspanel">` with `.ds-case` | **Driver Station trainer** — read the three lights, name the fault |
| `<div class="canid" data-reserved="0,1">` with `.ci-row` | **CAN ID assigner** — checks duplicates, reserved IDs, 0–63 range |
| `<div class="ftree">` with `.ft-row` | **File tree** — click a file to see what belongs in it |
| `<ol class="checklist" data-key="...">` | Install checklist with saved progress |
| `<ul class="order-list">` with `.order-item[data-pos]` | Order via drag or up/down buttons |
| `<details class="reveal">` | Hint / reveal-solution accordion |
| `.callout--why / --verified / --pitfall / --season / --tip / --note` | War-story & syntax sidebars |
| `.code` / `.code.with-lines` | Syntax-highlighted code block with copy button |
| `<div class="tablewrap"><table class="data">` | Comparison table that scrolls itself, not the page |

> **Code-sample convention:** use `//` line comments, not `/* */` block comments, inside
> `.code.with-lines` — the line numbering relies on single-line tokens.

---

## Content sources

Lessons draw on Team 2551’s onboarding curriculum and the official
[WPILib](https://docs.wpilib.org/), [REV](https://docs.revrobotics.com/),
[CTRE/Phoenix](https://pro.docs.ctr-electronics.com/), [Limelight](https://docs.limelightvision.io/),
and [PathPlanner](https://pathplanner.dev/) docs. Use the dated release notes in the course when older authoring specs refer to previous seasons.

---

Built for **FRC Team 2551 · Penguin Empire Robotics**.
