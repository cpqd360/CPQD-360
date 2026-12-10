import assert from "node:assert/strict";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const buildings = JSON.parse(readFileSync(path.join(root, "data/predios.json"), "utf8"));
const photoLoader = readFileSync(path.join(root, "predio.js"), "utf8");
const eventsPage = readFileSync(path.join(root, "events-page.js"), "utf8");
const workflow = readFileSync(path.join(root, ".github/workflows/publish-pages.yml"), "utf8");

test("building photos use the exact lowercase .jpg path for each building id", () => {
  const trackedPhotos = new Set(readdirSync(path.join(root, "img/predios")));
  for (const building of buildings) {
    assert.ok(trackedPhotos.has(`${building.id}.jpg`), `img/predios/${building.id}.jpg must exist with exact casing`);
  }
  assert.match(photoLoader, /img\.src\s*=\s*'img\/predios\/'\s*\+\s*predio\.id\s*\+\s*'\.jpg'/);
  assert.doesNotMatch(photoLoader, /predio\.foto/);
});

test("Pages artifact includes the root date utility module at its import path", () => {
  const modulePath = path.join(root, "events-date-utils.mjs");
  assert.ok(existsSync(modulePath), "events-date-utils.mjs must exist beside events-page.js");
  assert.match(eventsPage, /from\s+["']\.\/events-date-utils\.mjs["']/);
  assert.ok(workflow.includes("if (/\\.(html|css|js|mjs)$/.test(entry)"));
  assert.ok(workflow.includes("fs.copyFileSync(entry, `dist/${entry}`)"));
});
