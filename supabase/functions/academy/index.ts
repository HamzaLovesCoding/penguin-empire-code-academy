const supabaseUrl = Deno.env.get("SUPABASE_URL")?.replace(/\/$/, "");
const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
const origins = new Set((Deno.env.get("ACADEMY_ALLOWED_ORIGINS") || "").split(",").map((origin) => origin.trim()).filter(Boolean));
const secret = Deno.env.get("ACADEMY_AUTH_SECRET");
const utf8 = new TextEncoder();
const usernameFormat = /^[a-z0-9][a-z0-9_-]{2,23}$/;
const itemFormat = /^(?:(?:j|frc)-[a-z0-9-]{1,80}|check:[a-z0-9_.-]{1,60}:[0-9]{1,2})$/;
const uuidFormat = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

const toHex = (bytes: Uint8Array) => Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
const sha256 = async (value: string) => toHex(new Uint8Array(await crypto.subtle.digest("SHA-256", utf8.encode(value))));
const key = secret && utf8.encode(secret).length >= 32
  ? crypto.subtle.importKey("raw", utf8.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"])
  : null;

async function hmac(value: string) {
  if (!key) throw new Error("Academy credentials are unconfigured");
  return toHex(new Uint8Array(await crypto.subtle.sign("HMAC", await key, utf8.encode(value))));
}

async function upstream(path: string, body?: object, bearer = serviceKey) {
  const headers = {
    apikey: serviceKey!,
    Authorization: `Bearer ${bearer}`,
    "Content-Type": "application/json",
  };
  return await fetch(`${supabaseUrl}${path}`, {
    method: "POST", headers, body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(10000),
  });
}

type RpcResult = { state: string; retry_after?: number; items?: Record<string, [number | null, number]> };

async function rpc(name: string, args: object): Promise<RpcResult> {
  const result = await upstream(`/rest/v1/rpc/${name}`, args);
  if (!result.ok) throw new Error("Academy database request failed");
  return await result.json();
}

const isObject = (value: unknown): value is Record<string, unknown> =>
  !!value && typeof value === "object" && !Array.isArray(value);

const isImportItem = (entry: [string, unknown]): entry is [string, number] => {
  const [item, at] = entry;
  return itemFormat.test(item) && typeof at === "number" && Number.isSafeInteger(at) && at >= 0;
};

async function parseBody(request: Request) {
  const reader = request.body?.getReader();
  const decoder = new TextDecoder("utf-8", { fatal: true });
  if (!reader) return null;
  let content = "";
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > 32768) {
      await reader.cancel();
      return null;
    }
    content += decoder.decode(value, { stream: true });
  }
  const body: unknown = JSON.parse(content + decoder.decode());
  return isObject(body) ? body : null;
}

async function credentials(action: string, body: Record<string, unknown>) {
  const username = typeof body.username === "string" ? body.username.trim().toLowerCase() : "";
  const password = typeof body.password === "string" ? body.password : "";
  if (!usernameFormat.test(username) || !password.length || password.length > 128 ||
      (action === "signup" && password.length < 5) || !password.isWellFormed()) {
    return { state: "invalid_input" };
  }

  // Neither the Auth identifier nor the credential is derivable in a browser.
  // The password material is 68 ASCII bytes to fit below bcrypt's byte limit.
  const creating = action === "signup";
  const identity = await hmac(`username:${username}`);
  const email = `${identity}@academy.invalid`;
  const loginKey = creating ? await hmac(`signup:${username}`) : identity;
  const authPassword = `Aa1!${await hmac(`password:${username}:${password}`)}`;
  const lease = crypto.randomUUID();
  const admission = await rpc("academy_begin_login", { p_key: loginKey, p_lease: lease, p_signup: creating });
  if (admission.state !== "admitted") return admission;

  let result = "ignored";
  let error = "unavailable";
  let userId: string | null = null;
  let authAccess: string | undefined;
  try {
    const auth = await upstream(creating ? "/auth/v1/admin/users" : "/auth/v1/token?grant_type=password",
      creating ? { email, password: authPassword, email_confirm: true } : { email, password: authPassword });
    const authBody = await auth.json();
    const authCode = authBody.error_code ?? authBody.code;
    if (auth.ok) {
      const id = creating ? authBody.id : authBody.user?.id;
      if (typeof id === "string" && uuidFormat.test(id)) {
        userId = id;
        result = "success";
      }
      if (!creating && typeof authBody.access_token === "string") authAccess = authBody.access_token;
    } else if (!creating && authCode === "invalid_credentials") {
      result = "invalid";
    } else if (creating && ["email_exists", "user_already_exists"].includes(authCode)) {
      error = "username_taken";
    }
  } catch {
    // Transport and provider errors do not count as wrong passwords.
  }

  // Supabase issues its own session during password verification. Revoke it
  // in parallel with issuing the Academy session to stay within one deadline.
  const revokeAuth = authAccess
    ? upstream("/auth/v1/logout?scope=local", undefined, authAccess).catch(() => {})
    : undefined;
  try {
    const token = userId ? toHex(crypto.getRandomValues(new Uint8Array(32))) : null;
    const finish = await rpc("academy_finish_login", {
      p_key: loginKey, p_lease: lease, p_result: result, p_user_id: userId,
      p_token_hash: token ? await sha256(token) : null,
    });
    if (finish.state === "success") return { state: "ok", token, username };
    if (finish.state === "ignored") return { state: error };
    if (finish.state === "expired") return { state: "unavailable" };
    return finish;
  } finally {
    await revokeAuth;
  }
}

const statusByState: Record<string, number> = {
  ok: 200, invalid_input: 400, invalid: 401, unauthorized: 401,
  username_taken: 409, claimed: 409, changed: 409, locked: 429, busy: 429, unavailable: 503,
  progress_limit: 409, import_limit: 409,
};

Deno.serve(async (request) => {
  const headers = new Headers({ "Cache-Control": "no-store", Vary: "Origin" });
  const origin = request.headers.get("Origin");
  if (origin) {
    if (!origins.has(origin)) return new Response(null, { status: 403, headers });
    headers.set("Access-Control-Allow-Origin", origin);
    headers.set("Access-Control-Allow-Methods", "POST, OPTIONS");
    headers.set("Access-Control-Allow-Headers", "content-type, x-academy-session");
  }
  if (request.method === "OPTIONS") return new Response(null, { status: 204, headers });
  if (request.method !== "POST") return new Response(null, { status: 405, headers });
  headers.set("Content-Type", "application/json");
  const respond = (payload: RpcResult) => {
    if (payload.retry_after) headers.set("Retry-After", String(payload.retry_after));
    return new Response(JSON.stringify(payload), { status: statusByState[payload.state] || 503, headers });
  };

  if (!key || !supabaseUrl || !serviceKey || !origins.size) return respond({ state: "unavailable" });
  const body = await parseBody(request).catch(() => null);
  if (!body) return respond({ state: "invalid_input" });
  const { action } = body;

  try {
    if (action === "signin" || action === "signup") return respond(await credentials(action, body));
    if (action !== "read" && action !== "save" && action !== "import" && action !== "signout") {
      return respond({ state: "invalid_input" });
    }
    const token = request.headers.get("X-Academy-Session") || "";
    if (!/^[a-f0-9]{64}$/.test(token)) return respond({ state: "unauthorized" });

    if (action === "save" && (typeof body.item !== "string" || !itemFormat.test(body.item) ||
      typeof body.done !== "boolean" || typeof body.version !== "number" ||
      !Number.isSafeInteger(body.version) || body.version < 0)) {
      return respond({ state: "invalid_input" });
    }
    if (action === "import") {
      if (typeof body.browser !== "string" || !uuidFormat.test(body.browser) || !isObject(body.items)) {
        return respond({ state: "invalid_input" });
      }
      const items = Object.entries(body.items);
      if (items.length < 1 || items.length > 400 || !items.every(isImportItem)) {
        return respond({ state: "invalid_input" });
      }
      const now = Date.now();
      // Keep completed items when the old browser's clock was ahead.
      body.items = Object.fromEntries(items.map(([item, at]) => [item, at > now ? 0 : at]));
    }

    return respond(await rpc("academy_progress", { p_token_hash: await sha256(token), p_action: action, p_payload: body }));
  } catch {
    return respond({ state: "unavailable" });
  }
});
