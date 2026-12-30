// Minimal static dev server for the Penguin Empire 2551 tutorial site.
// Serves ./site on http://localhost:4321  ->  `node serve.mjs`
import http from "node:http";
import { readFile } from "node:fs/promises";
import { existsSync, statSync } from "node:fs";
import { extname, join, normalize } from "node:path";

const ROOT = join(process.cwd(), "site");
const PORT = process.env.PORT || 4321;
const { SITE_SUPABASE_URL: SB_URL, SITE_SUPABASE_ANON_KEY: SB_KEY } = process.env;
const ACCOUNTS = SB_URL && SB_KEY ? {
  url: new URL(SB_URL).origin, anonKey: SB_KEY,
  recoveryEnabled: process.env.SITE_ACCOUNT_RECOVERY === "true",
} : null;

const TYPES = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".txt": "text/plain; charset=utf-8",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".webp": "image/webp",
  ".svg": "image/svg+xml",
  ".ico": "image/x-icon",
  ".woff2": "font/woff2",
};

const server = http.createServer(async (req, res) => {
  try {
    let urlPath = decodeURIComponent(new URL(req.url, `http://localhost`).pathname);
    if (urlPath.endsWith("/")) urlPath += "index.html";
    let filePath = normalize(join(ROOT, urlPath));
    if (!filePath.startsWith(ROOT)) { res.writeHead(403); return res.end("Forbidden"); }
    // Allow extensionless lesson URLs -> .html
    if (!existsSync(filePath) && existsSync(filePath + ".html")) filePath += ".html";
    if (existsSync(filePath) && statSync(filePath).isDirectory()) filePath = join(filePath, "index.html");
    let data = await readFile(filePath);
    // Same account settings build-pages.mjs bakes in, so sign-in works locally.
    if (ACCOUNTS && extname(filePath) === ".html") {
      data = data.toString().replace(/<script([^>]*\bsrc="[^"]*\/assets\/js\/course\.js")/,
        `<script>window.SITE_SUPABASE=${JSON.stringify(ACCOUNTS).replace(/</g, "\\u003c")};</script>\n  <script$1`);
    }
    res.writeHead(200, { "Content-Type": TYPES[extname(filePath)] || "application/octet-stream" });
    res.end(data);
  } catch {
    // GitHub Pages answers a missing address with this page, so do the same here.
    res.writeHead(404, { "Content-Type": TYPES[".html"] });
    res.end(await readFile(join(ROOT, "404.html")).catch(() => "Not found"));
  }
});

server.listen(PORT, () => console.log(`Penguin Empire 2551 site → http://localhost:${PORT}`));
