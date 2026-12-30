// Run against a local site with BASE=http://localhost:4321 node feel-smoke.mjs.
// Answer feedback, the lesson bar, the finish screen, sound and Quick review.
// The browser uses an isolated profile, with account traffic disabled.
import { solvePractice } from "./practice-test.mjs";
import assert from "node:assert/strict";
import puppeteer from "puppeteer-core";

const base = process.env.BASE || "http://localhost:4321";
const browser = await puppeteer.launch({
  executablePath: process.env.CHROME || "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  headless: true,
});
try {
  const page = await browser.newPage();
  await page.setViewport({ width: 1280, height: 820 });
  const errors = [];
  let offline = false;
  page.on("pageerror", (e) => errors.push(e.message));
  await page.setRequestInterception(true);
  page.on("request", (r) => r.url().startsWith(base + "/") && !r.url().endsWith("/account.js") &&
    !(offline && r.url().includes("/lessons/")) ? r.continue() : r.abort());
  await page.evaluateOnNewDocument(() => {
    window.sounds = [];
    const start = OscillatorNode.prototype.start;
    OscillatorNode.prototype.start = function (...args) { sounds.push(this.frequency.value); return start.apply(this, args); };
  });
  const go = (path) => page.goto(base + path, { waitUntil: "domcontentloaded" });
  const text = (selector) => page.$eval(selector, (el) => el.textContent.trim().replace(/\s+/g, " "));
  const count = (selector) => page.$$eval(selector, (els) => els.length);
  const barOn = (on) => page.waitForFunction((on) => document.querySelector(".run-bar").classList.contains("is-on") === on, {}, on);

  /* Answers: one retry before the right one is given away. */
  await go("/lessons/java/loops.html");
  const answer = (n) => page.evaluate((n) => {
    const ch = document.querySelector('.challenge[data-kind="mcq"]');
    const wrong = ch.querySelectorAll(".option:not([data-correct]) input");
    (n < 0 ? ch.querySelector("[data-correct] input") : wrong[n]).click();
    ch.querySelector(".check-btn").click();
  }, n);
  const revealed = () => count('.challenge[data-kind="mcq"] .option.correct');
  await answer(0);
  assert.equal(await revealed(), 0);
  assert.match(await text('.challenge[data-kind="mcq"] .feedback'), /Try another answer/);
  await answer(1);
  assert.equal(await revealed(), 1);
  await answer(-1);
  assert.match(await text('.challenge[data-kind="mcq"] .feedback'), /^Correct/);

  /* The bar follows the exercises, then turns into the finish button. */
  assert.equal(await page.$eval(".run-bar", (el) => el.inert && !el.classList.contains("is-on")), true);
  await page.evaluate(() => document.querySelector(".challenge").scrollIntoView({ behavior: "instant" }));
  await barOn(true);
  assert.equal(await text(".run-bar button"), "Next exercise");
  assert.equal(await count(".run-steps .is-done"), 1);
  await page.evaluate(solvePractice);
  assert.equal(await text(".run-bar button"), "Finish lesson");
  await page.evaluate(() => document.querySelector(".mark-complete").scrollIntoView({ behavior: "instant", block: "center" }));
  await barOn(false);
  await page.evaluate(() => document.querySelector(".challenge").scrollIntoView({ behavior: "instant" }));
  await barOn(true);
  await new Promise((done) => setTimeout(done, 400));
  await page.click(".run-bar button");
  await page.waitForSelector(".finish[open]");
  assert.equal(await text("#finish-title"), "Lesson complete");
  assert.match(await text(".finish-stats"), /Right first try4 of 5.*Credits\+10/);
  assert.equal(await page.evaluate(() => document.activeElement.href), await page.$eval(".lesson-nav .next", (a) => a.href));
  await page.click(".finish .btn--ghost");
  await page.waitForFunction(() => !document.querySelector(".finish"));
  await barOn(false);
  await page.evaluate(() => {
    COURSE.readyList().filter((l) => l.unitId === "j1").forEach((l) => l.id !== "j-first-program" && Progress.set(l.id, true));
  });
  await go("/lessons/java/first-program.html");
  await page.evaluate(solvePractice);
  await page.evaluate(() => document.querySelector(".complete-btn").click());
  assert.equal(await text("#finish-title"), "Unit J1 complete");

  /* Sound: silent before any click, on by default, and mute is remembered. */
  await go("/dashboard.html");
  assert.match(await text(".stats, .a-st"), /Streak\s*1\s*day/);
  await page.click(".tb-sound");
  assert.equal(await page.$eval(".tb-sound", (b) => b.getAttribute("aria-pressed")), "false");
  await page.reload({ waitUntil: "domcontentloaded" });
  await page.click("h1");
  await page.evaluate(() => PEfeel.sound("right", 1));
  assert.equal(await page.evaluate(() => sounds.length), 0);
  await page.click(".tb-sound");
  assert.ok(await page.evaluate(() => sounds.length > 0));

  /* Quick review. */
  offline = true;
  await go("/play.html");
  await page.click("[data-play]");
  await page.waitForSelector(".play-error");
  offline = false;
  // The page's own copy of each answer, to play a round on purpose.
  const press = (right) => page.evaluate(async (right) => {
    const tidy = (s) => s.replace(/\s+/g, " ").trim();
    window.key ||= Promise.all(COURSE.readyList().filter((l) => Progress.isDone(l.id)).map(async (l) => {
      const doc = new DOMParser().parseFromString(await (await fetch(PEurl(l.href))).text(), "text/html");
      return [...doc.querySelectorAll('.challenge[data-kind="mcq"], .cp-q')].map((q) => ({
        prompt: tidy(q.querySelector(".cp-prompt, .challenge-prompt").textContent),
        options: [...q.querySelectorAll(".opt-text")].map((o) => tidy(o.textContent)).sort().join("|"),
        answer: tidy(q.querySelector("[data-correct] .opt-text").textContent),
      }));
    })).then((all) => all.flat());
    const prompt = tidy(document.querySelector(".play-prompt").textContent);
    const spans = [...document.querySelectorAll(".play-option span")].map((o) => tidy(o.textContent));
    const q = (await window.key).find((q) => q.prompt.endsWith(prompt) && q.options === [...spans].sort().join("|"));
    if (!q) throw new Error("No source for: " + prompt);
    return String(spans.findIndex((s) => (s === q.answer) === right) + 1);
  }, right).then((k) => page.keyboard.press(k));
  const next = async () => {
    await new Promise((done) => setTimeout(done, 280));
    await page.keyboard.press("Enter");
  };
  const state = () => page.evaluate(() => JSON.parse(localStorage.getItem("pe-review")) || {});
  const round = async (misses) => {
    await page.waitForSelector(".play-option");
    for (let i = 0; i < 10; i++) {
      assert.equal(await text("[data-at]"), `Question ${i + 1} of 10`);
      await press(!misses.includes(i));
      assert.equal(await count(".play-option.is-right"), 1);
      assert.equal(await count(".play-option.is-wrong"), misses.includes(i) ? 1 : 0);
      if (i === 0) {
        // A double press right after answering must not skip the explanation.
        await page.keyboard.press("Enter");
        assert.equal(await text("[data-at]"), "Question 1 of 10");
      }
      await next();
    }
    await page.waitForSelector(".play-end");
    return Number((await text(".play-score")).split(" ")[0]);
  };
  await page.click("[data-play]");
  const credits = await text("[data-balance]");
  const first = await round([2, 3]);
  assert.ok(first > 480 && first <= 800, "Score was " + first);
  assert.match(await text(".play-stats"), /8 of 10.*6 in a row/);
  assert.equal(await count(".play-missed li"), 2);
  assert.equal((await state()).missed.length, 2);
  assert.equal((await state()).best, first);
  assert.equal(await text("[data-balance]"), credits, "A review must not pay credits");
  await page.click("[data-play]");
  const second = await round([]);
  assert.ok(second > first);
  assert.equal(await text("h1"), "Perfect round");
  assert.match(await text(".play-record"), new RegExp("You beat " + first));
  assert.deepEqual((await state()).missed, [], "Missed questions should come back and clear");
  await page.click("[data-start]");
  assert.match(await text(".play-foot"), new RegExp(second));
  await page.evaluate(() => Progress.replaceItems({}));
  assert.equal(await page.evaluate(() => localStorage.getItem("pe-review")), null, "Signing out should clear the review");
  await page.click('[data-play="sample"]');
  await page.waitForSelector(".play-option");
  for (const width of [320, 390, 768, 1440]) {
    await page.setViewport({ width, height: 800 });
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), "Overflow at " + width);
  }
  assert.deepEqual(errors, []);
  console.log("Feel passed · retries, lesson bar, finish screen, sound and Quick review");
} finally {
  await browser.close();
}
