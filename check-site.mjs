// Exercise the built site at its project URL. A root server's implicit .html
// fallback would hide broken links in the published copy.
import { spawn } from "node:child_process";
import { once } from "node:events";
import { readFile } from "node:fs/promises";
import { createServer } from "node:http";
import { extname, resolve, sep } from "node:path";

const prefix = "/penguin-empire-code-academy";
const root = resolve("_site");
const env = { ...process.env, SITE_SUPABASE_URL: "", SITE_SUPABASE_ANON_KEY: "" };
async function run(file, ...args) {
  const child = spawn(process.execPath, [file, ...args], { stdio: "inherit", env });
  const [code] = await once(child, "exit");
  if (code !== 0) throw new Error(file + " failed");
}

await run("build-pages.mjs", prefix);
const types = {
  ".html": "text/html", ".js": "text/javascript", ".css": "text/css",
  ".txt": "text/plain", ".png": "image/png", ".jpg": "image/jpeg",
  ".webp": "image/webp", ".svg": "image/svg+xml", ".woff2": "font/woff2",
};
const server = createServer(async (req, res) => {
  try {
    const path = decodeURIComponent(new URL(req.url, "http://localhost").pathname);
    if (!path.startsWith(prefix + "/")) throw new Error();
    const file = resolve(root, path.slice(prefix.length + 1) + (path.endsWith("/") ? "index.html" : ""));
    if (!file.startsWith(root + sep)) throw new Error();
    const data = await readFile(file);
    res.setHeader("Content-Type", types[extname(file)] || "application/octet-stream");
    res.end(data);
  } catch {
    res.writeHead(404).end();
  }
});

server.listen(0, "127.0.0.1");
await once(server, "listening");
env.BASE = "http://127.0.0.1:" + server.address().port + prefix;
try {
  const checks = ["audit.mjs", "smoke.mjs", "rewards-smoke.mjs", "progress-smoke.mjs", "feel-smoke.mjs"];
  const results = await Promise.allSettled(checks.map((check) => run(check)));
  for (const result of results) {
    if (result.status === "rejected") {
      console.error(result.reason.message);
      process.exitCode = 1;
    }
  }
} finally {
  server.close();
}
