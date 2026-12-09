import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const host = "127.0.0.1";
const port = 5500;
const contentTypes = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
};

createServer(async (request, response) => {
  const url = new URL(request.url ?? "/", `http://${host}:${port}`);
  if (request.method !== "GET" && request.method !== "HEAD") {
    response.writeHead(405, { Allow: "GET, HEAD" }).end();
    return;
  }

  if (url.pathname === "/poc-auth" || url.pathname === "/poc-auth/") {
    response.writeHead(302, { Location: "/poc-auth/index.html" }).end();
    return;
  }
  if (!url.pathname.startsWith("/poc-auth/")) {
    response.writeHead(404).end("Not found");
    return;
  }

  let target;
  try {
    target = path.resolve(root, decodeURIComponent(url.pathname.slice("/poc-auth/".length)));
  } catch {
    response.writeHead(400).end("Bad request");
    return;
  }
  if (!target.startsWith(`${root}${path.sep}`)) {
    response.writeHead(403).end("Forbidden");
    return;
  }

  try {
    const body = await readFile(target);
    response.writeHead(200, { "Content-Type": contentTypes[path.extname(target)] ?? "application/octet-stream" });
    response.end(request.method === "HEAD" ? undefined : body);
  } catch {
    response.writeHead(404).end("Not found");
  }
}).listen(port, host, () => {
  process.stdout.write(`Serving POC at http://${host}:${port}/poc-auth/index.html\n`);
});
