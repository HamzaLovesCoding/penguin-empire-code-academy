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

export function start({ url, anonKey, progress, slots }) {
  const db = createClient(url, anonKey, { auth: { storageKey: "pe2551.auth" } });
  let user = null;
  let status = "synced"; // "saving" | "synced" | "offline"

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
          const sent = store.get(PENDING_KEY, {});
          await upload(sent);
          // Keep anything edited again while the request was out.
          const left = store.get(PENDING_KEY, {});
          for (const [item, at] of Object.entries(sent)) if (left[item] === at) delete left[item];
          store.set(PENDING_KEY, Object.keys(left).length ? left : null);
        } while (again);
      } finally { inFlight = null; }
    })();
    return inFlight;
  }

  async function pull() {
    const { data, error } = await db.from("progress").select("item_id, completed_at");
    if (error) throw error;
    const items = {};
    for (const row of data) if (row.completed_at) items[row.item_id] = Date.parse(row.completed_at);
    // Edits still waiting to upload are newer than what the server sent.
    for (const [item, at] of Object.entries(store.get(PENDING_KEY, {}))) {
      if (at === null) delete items[item]; else items[item] = at;
    }
    progress.replaceItems(items);
  }

  async function sync() {
    if (!user) return;
    setStatus("saving");
    try {
      if (store.get(MERGE_KEY, false)) {
        // Work done before signing in joins the account. Where the account
        // already has that item, the account's copy wins.
        await upload(progress.items(), { keepExisting: true });
        store.set(MERGE_KEY, null);
      }
      await flush();
      await pull();
      setStatus("synced");
    } catch {
      setStatus("offline");
    }
  }

  progress.onChange((change) => {
    if (!change || !user) return;
    store.set(PENDING_KEY, { ...store.get(PENDING_KEY, {}), [change.id]: change.completedAt });
    setStatus("saving");
    flush().then(() => setStatus("synced"), () => setStatus("offline"));
  });
  document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") sync(); });
  window.addEventListener("online", sync);

  db.auth.onAuthStateChange((event, session) => {
    const next = session?.user ?? null;
    const changed = next?.id !== user?.id;
    user = next;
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
    // Upload what we can first; the browser's copy is cleared next.
    await flush().catch(() => {});
    await db.auth.signOut({ scope: "local" });
    // Shared team laptops: the next person shouldn't see this student's work.
    store.set(PENDING_KEY, null);
    store.set(MERGE_KEY, null);
    progress.replaceItems({});
  }

  /* ---------------------------------------------------------------- UI --- */
  const dialog = buildDialog();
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
            <button class="btn btn--sm btn--ghost" type="button" data-signout>Sign out</button>
          </div>
        </details>`;
      slot.querySelector("[data-signout]").addEventListener("click", async (e) => {
        e.currentTarget.disabled = true;
        await signOut();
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
        <p class="account-hint" data-signup-only hidden>No email needed. There's no password reset,
          so pick one you'll remember. A programming lead can reset it if you get stuck.</p>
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
    const switchText = el.querySelector(".account-switch span");
    const switchBtn = el.querySelector(".account-switch button");
    let mode = "signin";

    function setMode(next) {
      mode = next;
      const up = mode === "signup";
      title.textContent = up ? "Create an account" : "Sign in";
      submit.textContent = up ? "Create account" : "Sign in";
      hint.hidden = !up;
      form.password.autocomplete = up ? "new-password" : "current-password";
      switchText.textContent = up ? "Already have an account?" : "New here?";
      switchBtn.textContent = up ? "Sign in" : "Create an account";
      error.textContent = "";
    }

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
  // No initial render: onAuthStateChange always fires once with the saved
  // session, so signed-in students never see a flash of "Sign in".
}

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
