import { resetPassword } from "./index.ts";

Deno.test("only a valid one-time claim reaches the password update", async () => {
  const code = crypto.randomUUID().replaceAll("-", "");
  const password = crypto.randomUUID();
  const id = crypto.randomUUID();
  const original = globalThis.fetch;
  const env = ["SUPABASE_URL", "SUPABASE_SECRET_KEYS", "SUPABASE_SERVICE_ROLE_KEY"];
  const previous = env.map((key) => Deno.env.get(key));
  const endpoint = "http://localhost:54321";
  let available = true;
  let updates = 0;
  const check = (ok: boolean) => { if (!ok) throw new Error("Unexpected recovery response"); };
  const send = (body: unknown, method = "POST") => resetPassword(new Request(endpoint, {
    method, headers: { "content-type": "application/json" },
    body: method === "POST" ? JSON.stringify(body) : null,
  }));
  try {
    Deno.env.set("SUPABASE_URL", endpoint);
    Deno.env.set("SUPABASE_SECRET_KEYS", JSON.stringify({ default: "test-only" }));
    globalThis.fetch = async (input, init) => {
      const req = new Request(input, init);
      check(new URL(req.url).origin === endpoint);
      if (req.url.endsWith("/rpc/claim_recovery_code")) {
        const row = await req.json();
        const expected = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(code));
        const hash = [...new Uint8Array(expected)].map((b) => b.toString(16).padStart(2, "0")).join("");
        if (row.student_name !== "rookie" || row.code_digest !== hash || !available) return Response.json(null);
        available = false;
        return Response.json(id);
      }
      check(req.url.endsWith("/admin/users/" + id) && req.method === "PUT");
      check((await req.json()).password === password);
      updates++;
      return Response.json({ id });
    };
    const body = { username: "rookie", code, password };
    check((await send(null, "OPTIONS")).status === 204);
    check((await send(null, "GET")).status === 405);
    check((await send({ ...body, password: "short" })).status === 400);
    check((await send({ ...body, username: "another" })).status === 400);
    check((await send({ ...body, code: "bad" })).status === 400);
    check(updates === 0);
    check((await send(body)).status === 200);
    check((await send(body)).status === 400);
    check(updates === 1);
  } finally {
    globalThis.fetch = original;
    env.forEach((name, i) => previous[i] === undefined ? Deno.env.delete(name) : Deno.env.set(name, previous[i]!));
  }
});
