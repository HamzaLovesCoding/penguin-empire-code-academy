const errors = {
  invalid: "The username or password is incorrect.",
  invalid_input: "Check the information you entered.",
  username_taken: "That username is already taken.",
  busy: "A sign-in is already in progress. Try again in a moment.",
  claimed: "This browser’s progress has already been imported to an account.",
  changed: "This item changed elsewhere. Check its current state and try again.",
  progress_limit: "Your account has reached its saved progress limit.",
  import_limit: "Your account has reached its browser import limit.",
  unauthorized: "Your session expired. Sign in again.",
  unavailable: "Accounts are temporarily unavailable. Try again in a moment.",
};

function errorFor(response) {
  if (response.state === "locked") {
    const minutes = Math.max(1, Math.ceil(response.retry_after / 60) || 15);
    return new Error(`Too many attempts. Try again in ${minutes} minute${minutes === 1 ? "" : "s"}.`);
  }
  return new Error(errors[response.state] || errors.unavailable);
}

function legacyBrowserId(key) {
  // A read/write transaction gives two tabs the same ID even on their first import.
  return new Promise((resolve, reject) => {
    const request = indexedDB.open("pe2551.account-import", 1);
    request.onupgradeneeded = () => request.result.createObjectStore("browsers");
    request.onerror = () => reject(request.error);
    request.onsuccess = () => {
      const db = request.result;
      const transaction = db.transaction("browsers", "readwrite");
      const store = transaction.objectStore("browsers");
      const lookup = store.get(key);
      let id;
      lookup.onsuccess = () => {
        id = lookup.result || crypto.randomUUID();
        if (!lookup.result) store.add(id, key);
      };
      transaction.oncomplete = () => { db.close(); resolve(id); };
      transaction.onabort = () => { db.close(); reject(transaction.error); };
    };
  });
}

export function initAccounts({ endpoint, sessionKey, session, read, write, legacyProgress, legacyKey, onChange }) {
  const importedKey = sessionKey + ":imported";
  const updatedKey = sessionKey + ":updated";
  const signInKey = sessionKey + ":signin";
  const isCurrent = (active) => !!active && active.token === session()?.token;
  let items = {};
  let loadedToken = null;
  let chain = Promise.resolve();
  let loadError = "";

  function queue(task) {
    const result = chain.then(task);
    chain = result.catch(() => {});
    return result;
  }

  async function request(action, active, payload) {
    const headers = { "Content-Type": "application/json" };
    if (active) headers["X-Academy-Session"] = active.token;
    try {
      const response = await fetch(endpoint, {
        method: "POST", headers, body: JSON.stringify({ action, ...payload }),
        credentials: "omit", cache: "no-store", keepalive: action === "save" || action === "signout",
        signal: AbortSignal.timeout(action === "signin" || action === "signup" ? 35000 : 15000),
      });
      return await response.json();
    } catch {
      throw errorFor({ state: "unavailable" });
    }
  }

  function apply(active, response) {
    if (!isCurrent(active)) return;
    if (response.state === "unauthorized") {
      write(sessionKey, null);
      items = {};
      loadedToken = null;
    } else if (response.items) {
      if (loadedToken !== active.token) items = {};
      // A read or another save can finish after a newer update. Keep the latest
      // version per item, including unchecked items.
      for (const [item, entry] of Object.entries(response.items)) {
        if (entry[1] >= (items[item]?.[1] || 0)) items[item] = entry;
      }
      loadedToken = active.token;
    }
    onChange();
    renderAccount();
  }

  // An expired token must stop hiding guest progress. Apply that response before
  // surfacing the message so the account form can reappear immediately.
  async function readAccount(active) {
    if (!isCurrent(active)) return;
    const response = await request("read", active);
    if (!isCurrent(active)) return;
    if (response.state === "unauthorized") {
      apply(active, response);
      show(errorFor(response).message);
      return;
    }
    if (response.state !== "ok") throw errorFor(response);
    loadError = "";
    apply(active, response);
  }

  function reload() {
    const active = session();
    if (!active) return Promise.resolve();
    return queue(async () => {
      try {
        await readAccount(active);
      } catch (error) {
        if (!isCurrent(active)) return;
        loadError = error.message;
        renderAccount();
      }
    });
  }

  function announceUpdate() {
    try { write(updatedKey, crypto.randomUUID()); } catch {}
  }

  async function save(active, item, done) {
    if (!isCurrent(active)) throw new Error("The active account changed. Try again.");
    const version = loadedToken === active.token ? items[item]?.[1] || 0 : null;
    if (version === null) {
      await readAccount(active);
      if (!isCurrent(active)) throw errorFor({ state: "unauthorized" });
      throw new Error("Progress refreshed. Check this item and try again.");
    }
    // Start keepalive writes immediately so leaving the page won't strand them
    // behind an unrelated network request.
    const response = await request("save", active, { item, done, version })
      .catch(() => ({ state: "unavailable" }));
    if (!isCurrent(active)) throw new Error("The active account changed. Try again.");
    if (response.state === "unavailable") {
      // The server may have saved successfully even when its reply was lost.
      await readAccount(active).catch(() => {});
      const saved = isCurrent(active) && items[item];
      if (saved && saved[1] > version && (saved[0] !== null) === done) {
        announceUpdate();
        return done;
      }
      throw errorFor(response);
    }
    apply(active, response);
    if (response.state !== "ok") throw errorFor(response);
    announceUpdate();
    return done;
  }

  const panel = document.getElementById("academy-account");
  const form = panel?.querySelector("form");
  const signedIn = panel?.querySelector("[data-signed-in]");
  const password = form?.querySelector("[name=password]");
  const submit = form?.querySelector("[type=submit]");
  const switchMode = form?.querySelector("[data-switch-mode]");
  const username = panel?.querySelector("[data-account-username]");
  const importButton = panel?.querySelector("[data-import]");
  const retryButton = panel?.querySelector("[data-reload-progress]");
  const signOut = panel?.querySelector("[data-signout]");
  const status = panel?.querySelector("[data-account-status]");
  let mode = "signin";
  let busy = false;
  let notice = "";

  function renderAccount() {
    if (!panel) return;
    const active = session();
    form.hidden = !!active;
    signedIn.hidden = !active;
    username.textContent = active?.username || "";
    importButton.hidden = !active || !!read(importedKey, false) || !Object.keys(legacyProgress()).length;
    retryButton.hidden = !active || !loadError;
    submit.disabled = switchMode.disabled = signOut.disabled = importButton.disabled = retryButton.disabled = busy;
    status.textContent = notice || loadError || (active && loadedToken !== active.token ? "Loading account progress…" : "");
  }

  function show(message) {
    notice = message;
    renderAccount();
  }

  async function work(operation) {
    if (busy) return;
    busy = true;
    show("");
    try {
      await operation();
    } catch (error) {
      show(error.message);
    } finally {
      busy = false;
      renderAccount();
    }
  }

  function chooseMode(next) {
    mode = next;
    const creating = mode === "signup";
    submit.textContent = creating ? "Create account" : "Sign in";
    switchMode.textContent = creating ? "Use an existing account" : "Create an account";
    password.autocomplete = creating ? "new-password" : "current-password";
    password.minLength = creating ? 5 : 1;
    password.value = "";
    panel.querySelector("[data-password-hint]").hidden = !creating;
    panel.querySelector("[data-username-hint]").hidden = !creating;
    show("");
  }

  if (panel) {
    chooseMode("signin");
    switchMode.addEventListener("click", () => {
      chooseMode(mode === "signin" ? "signup" : "signin");
      form.elements.username.focus();
    });
    form.addEventListener("submit", (event) => {
      event.preventDefault();
      work(async () => {
        if (session()) return;
        const signInId = crypto.randomUUID();
        try { write(signInKey, signInId); }
        catch { throw new Error("Allow browser storage to sign in on this device."); }

        show(mode === "signup" ? "Creating account…" : "Signing in…");
        const response = await request(mode, null, {
          username: form.elements.username.value, password: password.value,
        }).finally(() => { password.value = ""; });
        if (response.state !== "ok") throw errorFor(response);

        const active = { token: response.token, username: response.username };
        if (session() || read(signInKey, null) !== signInId) {
          void request("signout", active).catch(() => {});
          throw new Error("Another tab changed the sign-in. Check the active account.");
        }
        try { write(sessionKey, active); }
        catch {
          void request("signout", active).catch(() => {});
          throw new Error("Allow browser storage to sign in on this device.");
        }
        loadError = "";
        items = {};
        loadedToken = null;
        form.reset();
        chooseMode("signin");
        onChange();
        panel.focus();
        await reload();
      });
    });
    signOut.addEventListener("click", () => work(async () => {
      const active = session();
      if (!active) return;
      show("Signing out…");
      let revoked = false;
      try { revoked = (await request("signout", active)).state === "ok"; } catch {}
      if (!isCurrent(active)) return;
      write(sessionKey, null);
      loadError = "";
      items = {};
      loadedToken = null;
      onChange();
      show(revoked ? "Signed out." : "Signed out on this browser. The server could not confirm revocation.");
      form.elements.username.focus();
    }));
    retryButton.addEventListener("click", () => work(reload));
    importButton.addEventListener("click", () => work(async () => {
      const active = session();
      const local = legacyProgress();
      if (!active || !Object.keys(local).length) return;
      show("Importing progress…");
      const browser = await legacyBrowserId(legacyKey).catch(() => {
        throw new Error("Allow browser storage to import progress on this device.");
      });
      await queue(async () => {
        if (!isCurrent(active)) throw new Error("The active account changed. Try again.");
        const response = await request("import", active, { browser, items: local });
        if (response.state === "ok" || response.state === "claimed") {
          try { write(importedKey, true); } catch {}
        }
        if (!isCurrent(active)) return;
        apply(active, response);
        if (response.state !== "ok") throw errorFor(response);
        announceUpdate();
        show("Progress imported.");
      });
    }));
    panel.hidden = false;
    renderAccount();
  }

  window.addEventListener("storage", ({ key }) => {
    if (key === null || key === sessionKey) {
      items = {};
      loadedToken = null;
      loadError = "";
      show("");
      onChange();
      void reload();
    } else if (key === updatedKey) {
      void reload();
    } else if (key === importedKey) {
      renderAccount();
    }
  });
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible" && session()) void reload();
  });
  window.addEventListener("pageshow", (event) => {
    if (!event.persisted) return;
    onChange();
    renderAccount();
    if (session()) void reload();
  });
  if (session()) void reload();

  const visibleItems = () => loadedToken === session()?.token ? items : {};
  return {
    completed(item) { return visibleItems()[item]?.[0] != null; },
    lessons() {
      return Object.fromEntries(Object.entries(visibleItems())
        .filter(([item, [at]]) => !item.startsWith("check:") && at !== null)
        .map(([item, [at]]) => [item, at || true]));
    },
    save,
  };
}
