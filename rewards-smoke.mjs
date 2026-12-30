// Run against a local site with BASE=http://localhost:4321 node rewards-smoke.mjs.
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
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.setRequestInterception(true);
  page.on("request", (r) => r.url().startsWith(base + "/") && !r.url().endsWith("/account.js")
    ? r.continue() : r.abort());
  const go = (path) => page.goto(base + path, { waitUntil: "domcontentloaded" });
  const text = (selector) => page.$eval(selector, (el) => el.textContent);
  const count = (selector) => page.$$eval(selector, (els) => els.length);
  const listed = () => page.$$eval(".binder [data-card]", (els) => els.map((el) => Number(el.dataset.card)));
  // Fixes the next draws: 0 takes the first card left in the pack, .999 the last.
  const roll = (value) => page.evaluate((value) => { Math.random = () => value; }, value);
  const balance = async (value) => assert.equal(await text("[data-balance]"), String(value));
  await page.emulateMediaFeatures([{ name: "prefers-reduced-motion", value: "reduce" }]);
  await go("/lessons/java/what-is-programming.html");
  await balance(0);
  assert.ok(await page.$eval(".complete-btn", (btn) => btn.disabled));
  await page.evaluate(solvePractice);
  await page.click(".complete-btn");
  await balance(10);
  await page.waitForSelector(".finish[open]");
  await page.keyboard.press("Escape");
  await page.click(".complete-btn");
  assert.equal(await page.$(".finish[open]"), null, "Reviewing a finished lesson isn't a second finish");
  await balance(10);
  await go("/rewards.html");
  for (const [width, height] of [[348, 696], [390, 844]]) {
    await page.setViewport({ width, height });
    assert.ok(await page.$$eval(".pack-grid [data-pack]", (els) =>
      els.length === 6 && els.every((el) => el.getBoundingClientRect().bottom <= innerHeight)
    ), "Pack prices should fit at " + width);
  }
  await page.click('[data-pack="3"]');
  assert.equal(await page.$("[data-buy]"), null);
  assert.match(await text(".pack-bottom"), /2 lessons to go/);
  await page.keyboard.press("Escape");
  await page.click('[data-pack="1"]');
  const lines = (selector) => page.$$eval(selector, (els) => els.map((el) => el.textContent.trim()));
  assert.deepEqual(await lines(".pack-cards .card-face b"), ["Traction Wheel", "Omni Wheel", "Tank Tread", "Swerve Module"]);
  assert.deepEqual(await lines(".card-chance"), ["35% chance", "35% chance", "20% chance", "10% chance"]);
  await page.click('dialog [data-card="7"]');
  assert.equal(await text("#card-title"), "Swerve Module");
  assert.match(await text(".card-source"), /Drive Base pack, 10% chance/);
  await page.click('dialog [data-pack="1"]');
  assert.equal(await page.evaluate(() => document.activeElement.dataset.card), "7");
  await page.keyboard.press("Escape");
  await page.waitForFunction(() => document.activeElement.dataset.pack === "1");
  await page.click('[data-pack="0"]');
  assert.equal(await count(".pack-cards .card-tile"), 4);
  await roll(.999);
  await page.click("[data-buy]");
  assert.equal(await count(".pack-cards .card-tile"), 1);
  assert.equal(await text(".pack-cards .card-face b"), "Brushless Motor");
  assert.equal(await page.$(".pack-stage"), null, "Reduced motion should bypass the opening");
  await balance(0);
  assert.equal(await page.evaluate(() => PErewards.open(0)), null);
  await page.keyboard.press("Escape");
  await page.click('[data-pack="0"]');
  assert.deepEqual(await lines(".card-chance"), ["39% chance", "39% chance", "22% chance", "Owned"]);
  await page.keyboard.press("Escape");
  await page.click('.rewards-nav [href="#collection"]');
  await page.waitForSelector(".binder");
  assert.equal(await count(".binder .locked"), 31);
  assert.equal(await text("[data-card-count]"), "1/32");
  assert.equal(await count(".card-set"), 7);
  await page.click('[data-scope="owned"]');
  assert.deepEqual(await listed(), [3]);
  await page.click('.binder [data-card="3"]');
  assert.equal(await text("#card-title"), "Brushless Motor");
  await page.click("[data-save]");
  assert.equal(await text("[data-save]").then((s) => s.trim()), "Saved");
  await page.keyboard.press("Escape");
  await page.click('[data-scope="missing"]');
  assert.equal((await listed()).length, 31);
  await page.type('[data-filter="search"]', "#08");
  assert.deepEqual(await listed(), [7]);
  await page.click('.binder [data-card="7"]');
  await page.click("[data-save]");
  await page.keyboard.press("Escape");
  await balance(0);
  assert.equal(await text("[data-card-count]"), "1/32", "Saving a locked card must not unlock it");
  await page.reload({ waitUntil: "domcontentloaded" });
  await page.click('[data-scope="saved"]');
  assert.deepEqual(await listed(), [3, 7]);
  assert.equal(await count(".binder .card-grid"), 1);
  await page.click('.binder [data-card="3"]');
  await page.click("[data-save]");
  await page.keyboard.press("ArrowRight");
  assert.equal(await text("#card-title"), "Swerve Module");
  assert.equal(await count(".step-cards"), 0, "Removed cards should leave the Saved rotation");
  await page.keyboard.press("Escape");
  assert.deepEqual(await listed(), [7]);
  await page.click('[data-scope="owned"]');
  await page.click('.binder [data-card="3"]');
  await page.click("[data-save]");
  await page.keyboard.press("Escape");
  await page.click('[data-scope="saved"]');
  await page.click(".toggle-filters");
  await page.select('[data-filter="set"]', "Drive Base");
  await page.select('[data-filter="rarity"]', "Rare");
  assert.deepEqual(await listed(), [7]);
  await page.select('[data-filter="rarity"]', "Common");
  await page.waitForSelector(".binder-empty");
  await page.click(".binder-empty [data-clear]");
  assert.equal((await listed()).length, 32);
  await page.click(".toggle-filters");
  await page.select('[data-filter="sort"]', "rarity");
  assert.deepEqual((await listed()).slice(0, 3), [29, 30, 31]);
  await page.select('[data-filter="sort"]', "name");
  assert.equal((await listed())[0], 18);
  await page.type('[data-filter="search"]', "swerve");
  assert.deepEqual(await listed(), [7]);
  await go("/lessons/java/what-is-programming.html");
  await page.click(".complete-btn");
  await balance(0);
  await go("/lessons/frc/game-day.html");
  await page.click(".cl-box");
  await page.evaluate(solvePractice);
  await balance(0);
  await page.click(".complete-btn");
  await go("/lessons/java/variables.html");
  await page.evaluate(solvePractice);
  await page.click(".complete-btn");
  await page.waitForSelector(".finish[open]");
  await page.keyboard.press("Escape");
  await page.click(".lesson-reward a");
  await page.waitForSelector("dialog[open] #card-title");
  assert.equal(await text("#card-title"), "Frost Gear");
  assert.equal(page.url(), base + "/rewards.html#milestones");
  await page.keyboard.press("Escape");
  await balance(20);
  assert.equal(await text("[data-card-count]"), "2/32");
  assert.equal(await count(".milestone-row.earned"), 1);
  assert.equal(await text(".goal-label h2"), "Solar Drive");
  assert.deepEqual(await page.$eval(".goal-progress progress", (p) => [p.value, p.max]), [3, 6]);
  assert.equal(await page.$eval(".next-lesson", (a) => a.href), base + "/lessons/java/first-program.html");
  await page.click(".hide-earned input");
  assert.equal(await count(".milestone-row"), 7);
  await page.click(".milestone-row.current");
  assert.equal(await text("#card-title"), "Solar Drive");
  await page.keyboard.press("Escape");

  // Exercise the same item round trip as sign-out and account restore.
  const items = await page.evaluate(() => Progress.items());
  assert.ok("check:saved-cards:3" in items && "check:saved-cards:7" in items);
  await page.evaluate(() => Progress.replaceItems({}));
  await balance(0);
  assert.equal(await text("[data-card-count]"), "0/32");
  await page.evaluate((items) => Progress.replaceItems(items), items);
  await balance(20);
  assert.equal(await text("[data-card-count]"), "2/32");
  // Two offline devices can spend the same credits on different pieces.
  await page.evaluate(() => Progress.setChecklistStep("pack-cards", 12, true));
  assert.deepEqual(await page.evaluate(() => [...PErewards.snapshot().pending]), [12]);
  assert.equal(await page.evaluate(() => PErewards.open(0)), null);
  await balance(20);
  await page.evaluate(() => Progress.set(PErewards.snapshot().next.id, true));
  await balance(0);
  assert.equal(await text("[data-card-count]"), "3/32");
  // The real generator should land near the chances the page shows.
  const odds = await page.evaluate(() => {
    const items = Progress.items();
    delete Math.random;
    const frame = document.body.appendChild(document.createElement("iframe"));
    Math.random = frame.contentWindow.Math.random;
    for (const lesson of COURSE.readyList().slice(0, 10)) items[lesson.id] = 1;
    delete items["check:pack-cards:3"]; delete items["check:pack-cards:12"];
    const drawn = [0, 0, 0, 0], render = Progress._subs;
    Progress._subs = [];
    for (let i = 0; i < 3000; i++) { Progress.replaceItems(items); drawn[PErewards.open(0)]++; }
    Progress._subs = render;
    return drawn.map((n) => n / 30);
  });
  [35, 35, 20, 10].forEach((expected, i) => assert.ok(Math.abs(odds[i] - expected) < 4.5, `Odds were ${odds}`));
  await page.evaluate(() => {
    Progress.replaceItems({});
    const ready = COURSE.readyList();
    localStorage.setItem(COURSE.meta.storageKey, JSON.stringify(Object.fromEntries(ready.map((l) => [l.id, Date.now()]))));
  });
  await go("/rewards.html");
  await balance(640);
  await page.emulateMediaFeatures([{ name: "prefers-reduced-motion", value: "no-preference" }]);
  await page.click('[data-pack="5"]');
  await roll(.999);
  await page.click("[data-buy]");
  await page.waitForSelector(".skip-opening");
  assert.equal(await text("[data-card-count]"), "8/32", "The page should update after the reveal");
  assert.equal(await count(".card-back"), 1);
  await page.evaluate(() => Progress.replaceItems({ ...Progress.items(), "check:saved-cards:23": 1 }));
  assert.equal(await count('dialog [data-card="23"] .marked:not([hidden])'), 1);
  assert.equal(await count("dialog [data-buy]"), 1);
  assert.equal(await count(".pack-stage"), 1, "A saved card update should preserve an in-progress opening");
  await balance(590);
  await page.click(".skip-opening");
  assert.equal(await text("[data-card-count]"), "9/32");
  assert.equal(await page.$(".pack-stage"), null);
  await page.click("[data-replay]");
  await page.waitForSelector(".pack-stage");
  await page.waitForSelector(".pack-stage", { hidden: true, timeout: 6000 });
  assert.equal(await count(".card-back"), 0);
  await balance(590);
  await page.click("[data-replay]");
  await page.keyboard.press("Escape");
  await page.waitForSelector(".pack-stage", { hidden: true });
  await page.reload({ waitUntil: "domcontentloaded" });
  await balance(590);
  assert.equal(await text("[data-card-count]"), "9/32");
  // A double-click opens one pack, not two.
  await page.emulateMediaFeatures([{ name: "prefers-reduced-motion", value: "reduce" }]);
  await page.click('[data-pack="5"]');
  const buy = await page.$("[data-buy]").then((el) => el.boundingBox());
  await page.mouse.click(buy.x + buy.width / 2, buy.y + buy.height / 2, { count: 2 });
  await balance(540);
  await page.keyboard.press("Escape");
  // Every order of draws ends with the full set, for exactly the course's credits.
  for (const [id, left] of [[3, 4], [2, 4], [4, 4], [1, 4], [0, 4], [5, 2]]) {
    await page.click(`[data-pack="${id}"]`);
    for (let i = 0; i < left; i++) await page.click("[data-buy]");
    assert.equal(await page.$("[data-buy]"), null);
    assert.match(await text(".pack-bottom"), /Set complete/);
    await page.keyboard.press("Escape");
  }
  await go("/rewards.html#milestones");
  assert.equal(await count(".milestone-row.earned"), 8);
  assert.equal(await count(".milestone-row.current"), 0);
  await page.click(".next-lesson");
  await page.waitForSelector(".binder");
  await balance(0);
  assert.equal(await text("[data-card-count]"), "32/32");
  assert.equal(await page.$(".binder .locked"), null);
  for (const width of [320, 390, 768, 1025, 1440]) {
    await page.setViewport({ width, height: 800 });
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), "Overflow at " + width);
  }
  assert.deepEqual(errors, []);
  console.log("Rewards passed · credits, random draws and odds, pack opening and replay, saved cards, filters, milestones, restore and layouts");
} finally {
  await browser.close();
}
