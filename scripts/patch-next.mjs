#!/usr/bin/env node
/**
 * Runs after every install (npm "postinstall"), on any host.
 *
 * Next.js answers a malformed "Next-Router-State-Tree" request header with a 500 error page
 * (checked on 15.5.31 and 16.5.3). Next hides that header from middleware, so app code can't intercept it.
 * Browsers only send valid ones; a crafted one is someone trying to make the site look broken.
 * This patch makes Next treat a malformed header as absent, so the request gets the normal full page.
 * Next's own check (its superstruct schema) is unchanged; only the reaction to a failed check changes.
 *
 * It edits only that one catch block, in every Next runtime file that has it, then verifies no copy of
 * the old behaviour is left. If Next's code changes shape, the install fails loudly, so an upgrade can
 * never silently drop the protection.
 * Regression test: tests/e2e/security-headers.spec.ts "a crafted router-state header can't make a page crash".
 */
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";

const MESSAGE = "The router state header was sent but could not be parsed.";
const CATCH = new RegExp(
  String.raw`catch\s*\{\s*throw\s+(?:Object\.defineProperty\(\s*)?(?:new\s+)?Error\(\s*["']` +
    MESSAGE.replace(/\./g, "\\.") +
    String.raw`["']\s*\)(?:\s*,\s*["']__NEXT_ERROR_CODE["']\s*,\s*\{[^}]*\}\s*\))?\s*;?\s*\}`,
  "g",
);
const REPLACEMENT = "catch{return void 0/* urithi: malformed router state is treated as absent */}";

const require = createRequire(import.meta.url);
let root;
try {
  root = path.dirname(require.resolve("next/package.json"));
} catch {
  console.log("patch-next: next is not installed here, nothing to patch");
  process.exit(0);
}

function* jsFiles(dir) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) yield* jsFiles(p);
    else if (e.name.endsWith(".js")) yield p;
  }
}

let patched = 0;
let already = 0;
const leftovers = [];
for (const file of jsFiles(path.join(root, "dist"))) {
  const src = fs.readFileSync(file, "utf8");
  if (!src.includes(MESSAGE)) {
    if (src.includes("urithi: malformed router state")) already++;
    continue;
  }
  const out = src.replace(CATCH, REPLACEMENT);
  if (out.includes(MESSAGE)) leftovers.push(path.relative(root, file));
  if (out !== src) {
    fs.writeFileSync(file, out);
    patched++;
  }
}
if (leftovers.length) {
  console.error(`patch-next: Next.js changed shape; unpatched copies remain in:\n  ${leftovers.join("\n  ")}\nReview scripts/patch-next.mjs.`);
  process.exit(1);
}
if (patched + already === 0) {
  console.error("patch-next: found nothing to patch; Next.js may have changed. Review scripts/patch-next.mjs.");
  process.exit(1);
}
console.log(`patch-next: ${patched} file(s) patched, ${already} already patched`);
