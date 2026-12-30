/* ============================================================================
   account.js · optional student accounts. site.js loads this only when the
   build has Supabase settings (see "Accounts" in the README).

   Progress always lives in localStorage (the store in site.js). This module
   signs students in and keeps that copy in step with the `progress` table in
   their account, so a new laptop or a cleared browser doesn't lose it.
   ========================================================================= */
import { createClient } from "https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.119.2/+esm";

// Supabase Auth identifies people by email, so a username becomes an address
// at a reserved domain that can never receive mail. That only works with
// email confirmation turned off in the Supabase project.
const EMAIL_DOMAIN = "students.pe2551.invalid";
const USERNAME = /^[a-z0-9][a-z0-9_-]{2,23}$/;
// Mirrors the item_id check in the progress table, so one malformed key can't
// make a whole batch fail on the server.
const ITEM = /^((j|frc)-[a-z0-9-]{1,80}|check:[a-z0-9_.-]{1,60}:[0-9]{1,2})$/;
// Edits made while signed in that the server hasn't confirmed yet, as
// {item: completedAt | null}. Kept in storage so going offline or closing the
// tab mid-request doesn't drop them.
const PENDING_KEY = "pe2551.sync.pending";
const OWNER_KEY = "pe2551.sync.owner";
// Set at sign-in until this browser's progress has been added to the account.
const MERGE_KEY = "pe2551.sync.merge";

const store = {
  get(key, fallback) { try { return JSON.parse(localStorage.getItem(key)) ?? fallback; } catch { return fallback; } },
  set(key, value) {
    try { value == null ? localStorage.removeItem(key) : localStorage.setItem(key, JSON.stringify(value)); } catch {}
  },
};

const ERRORS = {
  invalid_credentials: "That username and password don't match.",
  user_already_exists: "That username is taken.",
  email_exists: "That username is taken.",
  weak_password: "Pick a longer password (at least 6 characters).",
  over_request_rate_limit: "Too many tries. Wait a minute and try again.",
  over_email_send_rate_limit: "Too many tries. Wait a minute and try again.",
};

export function start({ url, anonKey, recoveryEnabled = false, progress, slots }) {
  const db = createClient(url, anonKey, { auth: { storageKey: "pe2551.auth" } });
  let user = null;
  let status = "saving"; // "saving" | "synced" | "offline"

  /* ------------------------------------------------------------- sync --- */
  const toRow = (item, at) => ({
    user_id: user.id,
    item_id: item,
    completed_at: at === null ? null : new Date(at || Date.now()).toISOString(),
  });

  async function upload(items, { keepExisting = false } = {}) {
    const rows = Object.entries(items).filter(([item]) => ITEM.test(item)).map(([item, at]) => toRow(item, at));
    if (!rows.length) return;
    const { error } = await db.from("progress")
      .upsert(rows, { onConflict: "user_id,item_id", ignoreDuplicates: keepExisting });
    if (error) throw error;
  }

  let inFlight = null, again = false;
  function flush() {
    if (inFlight) { again = true; return inFlight; }
    inFlight = (async () => {
      try {
        do {
          again = false;
          const owner = user?.id;
          const sent = store.get(PENDING_KEY, {});
          await upload(sent);
          if (owner !== user?.id) return;
          // Keep anything edited again while the request was out.
          const left = store.get(PENDING_KEY, {});
          for (const [item, at] of Object.entries(sent)) if (left[item] === at) delete left[item];
          store.set(PENDING_KEY, Object.keys(left).length ? left : null);
        } while (again);
      } finally { inFlight = null; }
    })();
    return inFlight;
  }

  let revision = 0;
  async function pull() {
    const owner = user?.id;
    if (!owner) return;
    const atStart = revision;
    // Moderator accounts can also read other students' rows.
    const { data, error } = await db.from("progress").select("item_id, completed_at").eq("user_id", owner);
    if (error) throw error;
    if (owner !== user?.id) return;
    // A purchase or completion could have finished uploading while we read.
    if (revision !== atStart) return pull();
    const items = {};
    for (const row of data) if (row.completed_at) items[row.item_id] = Date.parse(row.completed_at);
    // Edits still waiting to upload are newer than what the server sent.
    for (const [item, at] of Object.entries(store.get(PENDING_KEY, {}))) {
      if (at === null) delete items[item]; else items[item] = at;
    }
    progress.replaceItems(items);
  }

  async function sync() {
    const owner = user?.id;
    if (!owner) return;
    setStatus("saving");
    try {
      if (store.get(MERGE_KEY, false)) {
        // Work done before signing in joins the account. Where the account
        // already has that item, the account's copy wins.
        await upload(progress.items(), { keepExisting: true });
        if (owner !== user?.id) return;
        store.set(MERGE_KEY, null);
      }
      await flush();
      if (owner !== user?.id) return;
      await pull();
      if (owner === user?.id) setStatus("synced");
    } catch {
      if (owner === user?.id) setStatus("offline");
    }
  }

  progress.onChange((change) => {
    if (!change || !user) return;
    const owner = user.id;
    revision++;
    store.set(PENDING_KEY, { ...store.get(PENDING_KEY, {}), [change.id]: change.completedAt });
    setStatus("saving");
    flush().then(() => {
      if (owner === user?.id && !store.get(MERGE_KEY, false)) setStatus("synced");
    }, () => { if (owner === user?.id) setStatus("offline"); });
  });
  document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") sync(); });
  window.addEventListener("online", sync);

  db.auth.onAuthStateChange((event, session) => {
    const next = session?.user ?? null;
    const changed = next?.id !== user?.id;
    const owner = store.get(OWNER_KEY, null);
    if (owner && owner !== next?.id) {
      store.set(PENDING_KEY, null);
      store.set(MERGE_KEY, null);
      progress.replaceItems({});
    }
    if (changed && user) {
      recovery?.close();
      // Don't leave answers, editor contents or grades on a shared laptop.
      if (document.body.dataset.lesson || document.body.dataset.exam) location.reload();
    }
    store.set(OWNER_KEY, next?.id);
    user = next;
    if (user && changed) status = "saving";
    render();
    // supabase-js deadlocks if its own calls are awaited inside this callback.
    if (user && changed) setTimeout(sync, 0);
  });

  /* ----------------------------------------------------------- actions --- */
  async function signIn(mode, username, password) {
    const name = username.trim().toLowerCase();
    if (!USERNAME.test(name)) {
      throw new Error("Usernames are 3–24 letters, numbers, - or _, starting with a letter or number.");
    }
    const email = `${name}@${EMAIL_DOMAIN}`;
    store.set(MERGE_KEY, true);
    const { data, error } = mode === "signup"
      ? await db.auth.signUp({ email, password, options: { data: { username: name } } })
      : await db.auth.signInWithPassword({ email, password });
    if (error) {
      store.set(MERGE_KEY, null);
      if (!ERRORS[error.code]) console.warn("Sign-in failed:", error);
      throw new Error(ERRORS[error.code] || "Couldn't sign in right now. Check your connection and try again.");
    }
    if (!data.session) {
      // Sign-up succeeded but Supabase wants the (unreachable) email confirmed.
      store.set(MERGE_KEY, null);
      throw new Error("Accounts aren't set up correctly yet. Let a programming lead know.");
    }
  }

  async function signOut() {
    // Signing out clears this device, including any work still in the queue.
    const owner = user?.id;
    if (store.get(MERGE_KEY, false)) await sync();
    else await flush().catch(() => setStatus("offline"));
    if (!owner || owner !== user?.id) return;
    const unsaved = store.get(MERGE_KEY, false) || Object.keys(store.get(PENDING_KEY, {})).length;
    if (unsaved && !window.confirm("Some progress hasn’t synced. Signing out will erase those changes from this computer. Sign out anyway?")) return;
    const { error } = await db.auth.signOut({ scope: "local" });
    if (error) throw error;
  }

  /* ---------------------------------------------------------------- UI --- */
  const dialog = buildDialog();
  const recovery = recoveryEnabled ? buildRecovery() : null;
  const displayName = () => user?.user_metadata?.username || user?.email?.split("@")[0] || "";
  const STATUS = {
    saving: "Saving…",
    synced: "Progress synced",
    offline: "Offline. Changes will sync when you reconnect.",
  };

  function setStatus(next) {
    status = next;
    document.querySelectorAll("[data-account-status]").forEach((el) => {
      el.textContent = STATUS[status];
      el.dataset.state = status;
    });
  }

  function render() {
    slots.forEach((slot) => {
      if (!user) {
        slot.innerHTML = `<button class="btn btn--sm btn--ghost account-signin" type="button">Sign in</button>`;
        slot.querySelector("button").addEventListener("click", () => dialog.open());
        return;
      }
      const name = displayName();
      slot.innerHTML = `
        <details class="account-menu">
          <summary class="account-avatar" aria-label="Account: ${esc(name)}" title="${esc(name)}">${esc(name[0]?.toUpperCase() || "?")}</summary>
          <div class="account-pop">
            <p class="account-name">Signed in as <b>${esc(name)}</b></p>
            <p class="account-status" data-account-status role="status"></p>
            ${recovery ? '<button class="link-button" type="button" data-get-code>Recovery code</button>' : ""}
            <button class="btn btn--sm btn--ghost" type="button" data-signout>Sign out</button>
          </div>
        </details>`;
      slot.querySelector("[data-get-code]")?.addEventListener("click", () => {
        slot.querySelector("details").open = false;
        recovery.show("issue");
      });
      slot.querySelector("[data-signout]").addEventListener("click", async (e) => {
        const button = e.currentTarget;
        button.disabled = true;
        try { await signOut(); }
        catch {
          const note = slot.querySelector("[data-account-status]");
          if (note) note.textContent = "Couldn’t sign out. Reconnect and try again.";
        } finally {
          button.disabled = false;
        }
      });
    });
    setStatus(status);
  }

  // One open menu at a time; close on outside click or Escape.
  document.addEventListener("click", (e) => {
    document.querySelectorAll(".account-menu[open]").forEach((m) => { if (!m.contains(e.target)) m.open = false; });
  });
  document.addEventListener("keydown", (e) => {
    if (e.key !== "Escape") return;
    document.querySelectorAll(".account-menu[open]").forEach((m) => { m.open = false; m.querySelector("summary").focus(); });
  });

  function buildDialog() {
    const el = document.createElement("dialog");
    el.className = "account-dialog";
    el.setAttribute("aria-labelledby", "account-dialog-title");
    el.innerHTML = `
      <form method="dialog" class="account-form" novalidate>
        <button class="account-close" type="button" aria-label="Close">×</button>
        <h2 id="account-dialog-title">Sign in</h2>
        <p class="account-lede">Save your progress to an account so it follows you to any computer.</p>
        <label>Username
          <input name="username" autocomplete="username" autocapitalize="none" spellcheck="false"
                 maxlength="24" required>
        </label>
        <label>Password
          <input name="password" type="password" autocomplete="current-password" minlength="6" maxlength="72" required>
        </label>
        <button class="link-button" type="button" data-forgot>Forgot password?</button>
        <p class="account-hint" data-reset-help role="status" hidden>Ask a programming lead to reset your password. Give them your username and keep your password private.</p>
        <p class="account-hint" data-signup-only hidden>No email needed. ${recoveryEnabled ? "After signing up, save a recovery code from your account menu." : "Save your username and password in a password manager."}</p>
        <p class="account-error" role="alert"></p>
        <button class="btn btn--primary account-submit" type="submit">Sign in</button>
        <p class="account-switch"><span></span> <button type="button" class="link-button"></button></p>
      </form>`;
    document.body.appendChild(el);

    const form = el.querySelector("form");
    const title = el.querySelector("h2");
    const submit = el.querySelector(".account-submit");
    const error = el.querySelector(".account-error");
    const hint = el.querySelector("[data-signup-only]");
    const help = el.querySelector("[data-reset-help]");
    const switchText = el.querySelector(".account-switch span");
    const switchBtn = el.querySelector(".account-switch button");
    let mode = "signin";

    function setMode(next) {
      mode = next;
      const up = mode === "signup";
      title.textContent = up ? "Create an account" : "Sign in";
      submit.textContent = up ? "Create account" : "Sign in";
      hint.hidden = !up;
      help.hidden = true;
      form.querySelector("[data-forgot]").hidden = up;
      form.password.autocomplete = up ? "new-password" : "current-password";
      switchText.textContent = up ? "Already have an account?" : "New here?";
      switchBtn.textContent = up ? "Sign in" : "Create an account";
      error.textContent = "";
    }

    form.querySelector("[data-forgot]").addEventListener("click", () => {
      if (!recovery) {
        help.hidden = false;
        form.querySelector("[data-forgot]").hidden = true;
        form.username.focus();
        return;
      }
      el.close();
      recovery.show("forgot");
    });
    el.addEventListener("close", () => { form.password.value = ""; });
    switchBtn.addEventListener("click", () => { setMode(mode === "signin" ? "signup" : "signin"); form.username.focus(); });
    el.querySelector(".account-close").addEventListener("click", () => el.close());
    // Clicking the backdrop (the dialog element itself, outside the form) closes it.
    el.addEventListener("click", (e) => { if (e.target === el) el.close(); });

    form.addEventListener("submit", async (e) => {
      e.preventDefault();
      if (!form.reportValidity()) return;
      submit.disabled = true;
      error.textContent = "";
      try {
        await signIn(mode, form.username.value, form.password.value);
        form.reset();
        el.close();
      } catch (err) {
        error.textContent = err.message;
      } finally {
        submit.disabled = false;
      }
    });

    return {
      open() {
        setMode("signin");
        el.showModal();
        form.username.focus();
      },
    };
  }
  function buildRecovery() {
    const el = document.createElement("dialog");
    el.className = "account-dialog";
    el.setAttribute("aria-labelledby", "recovery-title");
    el.innerHTML = `
      <form class="account-form recovery-form">
        <button class="account-close" type="button" aria-label="Close">×</button>
        <h2 id="recovery-title"></h2>
        <p class="account-lede"></p>
        <label>Username<input name="username" autocomplete="username" autocapitalize="none" spellcheck="false" maxlength="24" required></label>
        <label>Recovery code<textarea name="code" autocomplete="off" autocapitalize="none" spellcheck="false" maxlength="48" rows="2" required></textarea></label>
        <label><span data-password-label></span><input name="password" type="password" maxlength="72" required></label>
        <label>Confirm new password<input name="confirm" type="password" autocomplete="new-password" maxlength="72" required></label>
        <p class="account-error" role="alert" tabindex="-1"></p>
        <button class="btn btn--primary account-submit" type="submit"></button>
        <button class="link-button" data-back type="button">Back to sign in</button>
      </form>`;
    document.body.appendChild(el);
    const form = el.querySelector("form");
    const error = form.querySelector(".account-error");
    const back = form.querySelector("[data-back]");
    const submit = form.querySelector("[type=submit]");
    const title = form.querySelector("h2");
    const lede = form.querySelector(".account-lede");
    let mode;
    function show(next) {
      mode = next;
      form.reset();
      error.textContent = "";
      const issue = mode === "issue";
      const names = { issue: "Recovery code", forgot: "Reset password", saved: "Save your code", reset: "Password changed" };
      const copy = {
        issue: "Confirm your password to create a one-time code. This replaces your old code.",
        forgot: "Use the code you saved from your account menu. If you don’t have one, ask a programming lead for a reset.",
        saved: "Keep this code in a password manager. It works once, expires in a year and won’t be shown again.",
        reset: "Sign in with your new password. Create a fresh recovery code in your account menu.",
      };
      title.textContent = names[mode];
      lede.textContent = copy[mode];
      for (const field of form.querySelectorAll("input, textarea")) {
        const visible = mode === "forgot" || (issue && field.name === "password") || (mode === "saved" && field.name === "code");
        field.disabled = !visible;
        field.closest("label").hidden = !visible;
      }
      form.code.readOnly = mode === "saved";
      form.password.autocomplete = issue ? "current-password" : "new-password";
      form.password.minLength = issue ? 6 : 8;
      form.querySelector("[data-password-label]").textContent = issue ? "Current password" : "New password · 8+ characters";
      submit.textContent = { issue: "Create code", forgot: "Reset password", saved: "I’ve saved it", reset: "Sign in" }[mode];
      back.hidden = mode !== "forgot";
      if (!el.open) el.showModal();
      (form.querySelector("input:enabled, textarea:enabled") || submit).focus();
    }
    el.querySelector(".account-close").addEventListener("click", () => el.close());
    el.addEventListener("close", () => form.reset());
    el.addEventListener("cancel", (e) => { if (submit.disabled) e.preventDefault(); });
    back.addEventListener("click", () => { el.close(); dialog.open(); });
    form.code.addEventListener("click", () => { if (form.code.readOnly) form.code.select(); });
    form.addEventListener("submit", async (e) => {
      e.preventDefault();
      if (mode === "saved" || mode === "reset") {
        el.close();
        if (mode === "reset") dialog.open();
        return;
      }
      submit.disabled = back.disabled = form.querySelector(".account-close").disabled = true;
      error.textContent = "";
      const unavailable = "Recovery is unavailable. Try again later or ask a programming lead for a reset.";
      const fail = (message) => { error.textContent = message; error.focus(); };
      try {
        const password = form.password.value;
        if (mode === "issue") {
          const owner = user?.id;
          if (!owner) return el.close();
          const { error: authError } = await db.auth.signInWithPassword({ email: user.email, password });
          if (authError) return fail(ERRORS[authError.code] || unavailable);
          if (!el.open || owner !== user?.id) return;
          const { data, error: rpcError } = await db.rpc("issue_recovery_code");
          if (!el.open || owner !== user?.id) return;
          if (rpcError || !data) return fail(unavailable);
          show("saved");
          form.code.value = data.match(/.{4}/g).join("-");
          form.code.select();
        } else {
          const username = form.username.value.trim().toLowerCase();
          const code = form.code.value.toLowerCase().replace(/[\s-]/g, "");
          if (!USERNAME.test(username) || !/^[a-f0-9]{32}$/.test(code)) return fail("Enter your username and the full 32-character recovery code.");
          if (password !== form.confirm.value) return fail("The passwords don’t match.");
          if (new TextEncoder().encode(password).length > 72) return fail("Choose a shorter password (up to 72 bytes).");
          const response = await fetch(url + "/functions/v1/reset-password", {
            method: "POST", headers: { "Content-Type": "application/json", apikey: anonKey },
            body: JSON.stringify({ username, code, password }),
          });
          const { result } = await response.json();
          if (!el.open) return;
          if (response.ok && result === "reset") show("reset");
          else if (result === "invalid") fail("Check your username and code. Used or expired codes won’t work.");
          else if (result === "consumed") fail("The code was used but the password could not be changed. Ask a programming lead for help.");
          else fail(unavailable);
        }
      } catch {
        fail(unavailable);
      } finally {
        submit.disabled = back.disabled = form.querySelector(".account-close").disabled = false;
        if (mode === "reset") submit.focus();
      }
    });
    return { show, close: () => el.close() };
  }
  // No initial render: onAuthStateChange always fires once with the saved
  // session, so signed-in students never see a flash of "Sign in".
}

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
