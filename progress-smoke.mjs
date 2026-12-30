// Account endpoints are intercepted before navigation. This suite never
// needs a Supabase project or leaves a student record behind.
import { randomUUID } from "node:crypto";
import assert from "node:assert/strict";
import puppeteer from "puppeteer-core";
import { solvePractice } from "./practice-test.mjs";

const base = process.env.BASE || "http://localhost:4321";
const browser = await puppeteer.launch({
  executablePath: process.env.CHROME || "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  headless: true,
});
try {
  const page = await browser.newPage();
  const errors = [];
  page.setDefaultTimeout(12000);
  page.on("pageerror", e => errors.push(e.message));
  const code = randomUUID().replaceAll("-", "");
  const password = randomUUID();
  let resets = 0;
  await page.evaluateOnNewDocument(() => {
    Object.defineProperty(window, "SITE_SUPABASE", {
      get: () => ({ url: "https://academy.invalid", anonKey: "test", recoveryEnabled: sessionStorage.recovery === "on" }),
      set() {},
    });
  });
  const mock = `export function createClient(url, key, options) {
    const user = { id: "demo", email: "rookie@students.pe2551.invalid" };
    const moderator = options.auth.storageKey === "pe2551.moderator.auth";
    const now = new Date().toISOString();
    let callback;
    return {
      auth: {
        onAuthStateChange(fn) { callback = fn; setTimeout(() => fn("INITIAL_SESSION", moderator ? { user } : null), 0); },
        signInWithPassword() { callback("SIGNED_IN", { user }); return { data: { session: { user } } }; },
        signOut() { callback("SIGNED_OUT", null); return {}; },
      },
      async rpc(name) {
        if (name === "is_moderator") return { data: true };
        if (name === "moderator_roster") return { data: [
          { user_id: "student", username: "learner", joined_at: now, is_moderator: false }
        ] };
        if (name === "issue_recovery_code") return { data: "${code}" };
        throw new Error("Unexpected RPC " + name);
      },
      from() {
        return {
          upsert() { return sessionStorage.offline ? { error: new Error("offline") } : {}; },
          select() { return this; }, eq() { return { data: [] }; },
          not() { return this; }, order() { return this; },
          range(from, to) {
            return { data: JSON.parse(sessionStorage.rosterItems).slice(from, to + 1)
              .map(item_id => ({ user_id: "student", item_id, completed_at: now })) };
          },
        };
      },
    };
  }`;
  await page.setRequestInterception(true);
  page.on("request", r => {
    const href = r.url();
    const headers = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "apikey,content-type" };
    if (href.includes("@supabase/supabase-js")) return r.respond({ headers, contentType: "text/javascript", body: mock });
    if (href === "https://academy.invalid/functions/v1/reset-password") {
      if (r.method() === "OPTIONS") return r.respond({ status: 204, headers });
      const data = JSON.parse(r.postData());
      if (data.code === code && data.password === password && data.username === "rookie") resets++;
      return r.respond({ headers, contentType: "application/json", body: JSON.stringify({ result: "reset" }) });
    }
    return href.startsWith(base + "/") ? r.continue() : r.abort();
  });
  await page.emulateMediaFeatures([{ name: "prefers-reduced-motion", value: "reduce" }]);
  const go = async path => {
    const response = await page.goto(base + path, { waitUntil: "domcontentloaded" });
    assert.ok(response.ok(), path);
    await page.waitForSelector(".account-signin");
  };
  const href = selector => page.$eval(selector, a => a.href);
  const type = (name, value) => page.type(".recovery-form [name=" + name + "]", value);
  await page.setViewport({ width: 375, height: 812 });
  await go("/dashboard.html");
  await page.click(".menu-toggle");
  assert.ok(await page.evaluate(() => document.activeElement.matches(".sb-close") && document.querySelector(".portal-main").inert));
  await page.keyboard.press("Escape");
  assert.ok(await page.evaluate(() => document.activeElement.matches(".menu-toggle") && !document.querySelector(".portal-main").inert));
  await page.keyboard.press("/");
  await page.keyboard.type("exam");
  await page.keyboard.press("Escape");
  await page.keyboard.press("/");
  await page.keyboard.press("Enter");
  assert.equal(page.url(), base + "/dashboard.html");
  await page.keyboard.type("exam");
  await page.keyboard.press("ArrowDown");
  await Promise.all([page.waitForNavigation({ waitUntil: "domcontentloaded" }), page.keyboard.press("Enter")]);
  assert.equal(page.url(), base + "/exam/frc.html");
  await page.waitForSelector(".account-signin");
  await page.click(".account-signin");
  await page.click("[data-forgot]");
  await page.waitForSelector("[data-reset-help]", { visible: true });
  assert.equal(await page.$(".recovery-form"), null);
  await page.evaluate(() => { sessionStorage.recovery = "on"; });
  await go("/dashboard.html");
  assert.equal(await href(".up-go a"), base + "/lessons/java/what-is-programming.html");
  await page.click(".account-signin");
  await page.type(".account-dialog[open] [name=username]", "rookie");
  await page.type(".account-dialog[open] [name=password]", randomUUID());
  await page.click(".account-dialog[open] .account-submit");
  await page.waitForSelector(".account-avatar");
  await page.click(".account-avatar");
  await page.click("[data-get-code]");
  await type("password", randomUUID());
  await page.click(".recovery-form .account-submit");
  await page.waitForFunction(() => document.querySelector("#recovery-title").textContent === "Save your code");
  const saved = await page.$eval(".recovery-form textarea", el => el.value);
  assert.equal(saved.replaceAll("-", ""), code);
  await page.click(".recovery-form .account-submit");
  await page.click(".account-avatar");
  await page.evaluate(() => {
    sessionStorage.offline = "yes";
    Progress.set(COURSE.readyList()[0].id, true);
  });
  await page.waitForSelector('[data-account-status][data-state="offline"]');
  let warned = false;
  page.once("dialog", async dialog => {
    warned = dialog.message().includes("hasn’t synced");
    await dialog.dismiss();
  });
  await page.click("[data-signout]");
  await page.waitForSelector("[data-signout]:enabled");
  assert.ok(warned);
  assert.equal(await page.evaluate(() => Progress.doneCount()), 1);
  await page.evaluate(() => { delete sessionStorage.offline; });
  await page.click("[data-signout]");
  await page.waitForSelector(".account-signin");
  assert.equal(await page.evaluate(() => Progress.doneCount()), 0);
  await page.click(".account-signin");
  await page.click("[data-forgot]");
  await type("username", "Rookie");
  await type("code", saved);
  await type("password", password);
  await type("confirm", password.slice(0, -1));
  await page.click(".recovery-form .account-submit");
  assert.match(await page.$eval(".recovery-form .account-error", el => el.textContent), /match/);
  assert.equal(resets, 0);
  await type("confirm", password.at(-1));
  await page.click(".recovery-form .account-submit");
  await page.waitForFunction(() => document.querySelector("#recovery-title").textContent === "Password changed");
  assert.equal(resets, 1);
  await page.click(".recovery-form .account-submit");
  await page.keyboard.press("Escape");

  await go("/lessons/java/variables.html");
  await page.type(".answer-input", "2");
  await page.keyboard.press("Enter");
  assert.ok(await page.$(".answer-input.correct"));
  await page.keyboard.press("Backspace");
  assert.equal(await page.$(".answer-input.correct"), null);
  await go("/lessons/java/first-program.html");
  await page.type(".answer-input", "penguin empire!");
  await page.keyboard.press("Enter");
  assert.match(await page.$eval(".feedback.bad", el => el.textContent), /capitalization/);
  await go("/lessons/frc/moving-a-motor.html");
  await page.type(".answer-input", "50%, in reverse.");
  await page.keyboard.press("Enter");
  assert.ok(await page.$(".answer-input.correct"));
  await go("/lessons/frc/encoders.html");
  await page.waitForSelector("[data-starter] .sb-download:enabled");
  assert.equal(await page.$eval("[data-starter] .sandbox-title b", el => el.textContent), "Starter code");

  const scoreZero = () => page.evaluate(() => {
    const cp = document.querySelector(".checkpoint");
    cp.querySelectorAll(".cp-q").forEach(q => q.querySelector(".option:not([data-correct]) input").click());
    cp.querySelector(".check-btn").click();
  });
  for (const track of ["java", "frc"]) {
    const exam = "/exam/" + track + ".html";
    const result = () => page.evaluate(t => Progress.exam(t), track);
    await go(exam);
    await page.click(".checkpoint .check-btn");
    assert.equal((await result()).attempted, 0);
    await scoreZero();
    assert.deepEqual((await result()).sections, [0, null, null, null, null]);
    await page.evaluate(solvePractice);
    await scoreZero();
    assert.equal((await result()).score, 25);
    await go(exam);
    assert.equal((await result()).score, 25);
    assert.equal(await page.$eval(".exam-finish a", a => a.href), base +
      (track === "java" ? "/lessons/frc/what-programmers-do.html" : "/dashboard.html"));
  }

  await page.evaluate(() => {
    Progress.replaceItems({});
    COURSE.readyList().filter(l => l.trackId === "java").forEach(l => Progress.set(l.id, true));
  });
  await page.setViewport({ width: 1440, height: 900 });
  await go("/syllabus.html");
  assert.deepEqual(await page.$$eval(".syl-lessons a.is-next", links => links.map(a => a.dataset.sylExam)), ["java"]);
  await go("/dashboard.html");
  assert.equal(await href(".up-go a"), base + "/exam/java.html");
  assert.equal(await page.$eval(".sb-scroll", el => el.scrollTop), 0);
  await page.evaluate(() => {
    Progress.setChecklistStep("exam.java.s1", 0, true);
    Progress.setChecklistStep("exam.java.s2", 3, true);
    sessionStorage.rosterItems = JSON.stringify(Object.keys(Progress.items()));
  });
  await page.goto(base + "/moderator/", { waitUntil: "domcontentloaded" });
  await page.waitForSelector(".roster .roster-score");
  assert.equal(await page.$eval(".roster-score", el => el.textContent), "Exam 3/10");
  assert.match(await page.$eval("td.c-now", el => el.textContent), /Phase 1 Exam/);
  const csv = await page.evaluate(async () => {
    let file;
    URL.createObjectURL = blob => { file = blob; return "blob:test"; };
    HTMLAnchorElement.prototype.click = () => {};
    document.querySelector("[data-export]").click();
    return file.text();
  });
  assert.match(csv, /java_best_correct,java_graded,java_section_1/);
  assert.match(csv, /Phase 1 Exam · Java & OOP,0,3,10,0,3,,,/);
  await page.click("td.c-name a");
  await page.waitForSelector(".now-card .mod-sections");
  assert.equal(await href(".now-card .now-t a"), base + "/exam/java.html");
  assert.deepEqual(await page.$$eval(".mod-sections span", els => els.map(e => e.textContent)), ["0/5", "3/5", "—", "—", "—"]);
  await page.setViewport({ width: 320, height: 720 });
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  await page.setViewport({ width: 1440, height: 900 });
  await go("/lessons/java/kitchen-4.html");
  assert.equal(await href(".lesson-nav .next"), base + "/exam/java.html");
  assert.equal(await page.$eval(".complete-btn", btn => btn.disabled), false);
  assert.equal(await page.$eval(".practice-jump", el => el.textContent), "Prior completion");
  assert.equal(await page.$eval(".saved-mark", el => el.textContent), "");
  await go("/lessons/frc/game-day.html");
  assert.equal(await href(".lesson-nav .next"), base + "/exam/frc.html");
  assert.equal(await href(".season-link"), base + "/reference/docs.html#season-2027");
  await page.click(".practice-next");
  assert.ok(await page.evaluate(() => document.activeElement.matches("[data-step]")));
  await page.evaluate(solvePractice);
  await go("/lessons/frc/game-day.html");
  assert.equal(await page.$eval(".complete-btn", btn => btn.disabled), false);
  assert.deepEqual(errors, []);
  console.log("Simulated recovery and moderator CSV, keyboard controls, exam retries, saved practice and navigation passed");
} finally {
  await browser.close();
}
