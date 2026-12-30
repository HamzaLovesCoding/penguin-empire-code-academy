import { createClient } from "npm:@supabase/supabase-js@2.119.2";

const headers = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Cache-Control": "no-store",
};
const reply = (status: number, result: string) => Response.json({ result }, { status, headers });

export async function resetPassword(request: Request): Promise<Response> {
  if (request.method === "OPTIONS") return new Response(null, { status: 204, headers });
  if (request.method !== "POST") return reply(405, "method");
  if (!request.headers.get("content-type")?.startsWith("application/json")) return reply(415, "format");
  if (Number(request.headers.get("content-length")) > 2048) return reply(413, "size");

  const body = await request.json().catch(() => null);
  const { username, code, password } = body ?? {};
  if (typeof password !== "string" || password.length < 8 || new TextEncoder().encode(password).length > 72) {
    return reply(400, "password");
  }
  if (typeof username !== "string" || !/^[a-z0-9][a-z0-9_-]{2,23}$/.test(username)
    || typeof code !== "string" || !/^[0-9a-f]{32}$/.test(code)) return reply(400, "invalid");

  try {
    const secret = JSON.parse(Deno.env.get("SUPABASE_SECRET_KEYS") || "{}").default
      || Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
    const admin = createClient(Deno.env.get("SUPABASE_URL")!, secret, {
      auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    });
    const hash = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(code));
    const digest = Array.from(new Uint8Array(hash), (b) => b.toString(16).padStart(2, "0")).join("");
    const { data: id, error } = await admin.rpc("claim_recovery_code", {
      student_name: username, code_digest: digest,
    });
    if (error) return reply(503, "unavailable");
    if (!id) return reply(400, "invalid");
    const update = await admin.auth.admin.updateUserById(id, { password });
    if (update.error) return reply(422, "consumed");
    return reply(200, "reset");
  } catch {
    // Neither the password nor the recovery code belongs in a function log.
    return reply(503, "unavailable");
  }
}

if (import.meta.main) Deno.serve(resetPassword);
