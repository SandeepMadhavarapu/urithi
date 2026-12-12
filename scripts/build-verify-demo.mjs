// Builds the Urithi Verify prototype into ONE self-contained HTML file
// (dist/urithi-verify-demo.html) so it can be shared as a link or opened offline.
// It bundles the same components and tested engine the Next.js app uses.
import { build } from "esbuild";
import { execFileSync } from "node:child_process";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const out = path.join(root, "dist");
mkdirSync(out, { recursive: true });

const js = await build({
  entryPoints: [process.env.DEMO_ENTRY ?? path.join(root, "demo/standalone.tsx")],
  nodePaths: [path.join(root, "node_modules")],
  bundle: true,
  minify: true,
  format: "iife",
  target: "es2020",
  jsx: "automatic",
  alias: { "@": root },
  define: { "process.env.NODE_ENV": '"production"' },
  write: false,
  legalComments: "none",
});

const cssPath = path.join(out, "verify.css");
execFileSync(
  path.join(root, "node_modules/.bin/tailwindcss"),
  ["-c", path.join(root, "tailwind.config.ts"), "-i", path.join(root, "app/globals.css"), "-o", cssPath, "--minify",
   "--content", `${root}/components/verify/**/*.tsx,${root}/components/site/**/*.tsx,${root}/demo/**/*.tsx${process.env.DEMO_CONTENT ? "," + process.env.DEMO_CONTENT : ""}`],
  { stdio: "inherit" },
);
const fonts = await build({
  entryPoints: [path.join(root, "styles/fonts.css")],
  bundle: true,
  minify: true,
  loader: { ".woff2": "dataurl", ".woff": "empty" },
  outdir: out,
  write: false,
});
const css = fonts.outputFiles.map((f) => f.text).join("") + readFileSync(cssPath, "utf8");
const script = js.outputFiles[0].text.replace(/<\/script/gi, "<\\/script");

const html = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Urithi Verify prototype</title>
<meta name="claude:search" content="Interactive concept prototype of an online claim for a deceased relative's small mobile-money balance in Kenya. Visitors walk through the family claim, a relative's objection link, a basic-phone menu and a staff review console with fraud flags and two-person approval. Night &amp; Brass design: warm black, forest-ink surfaces and brass for money; all data is simulated.">
<style>${css}</style>
</head>
<body>
<div id="root"><p style="padding:24px;font:16px system-ui">Loading the Urithi Verify prototype…</p></div>
<script>${script}</script>
</body>
</html>
`;
writeFileSync(path.join(out, process.env.DEMO_OUT ?? "urithi-verify-demo.html"), html);
console.log(`dist/urithi-verify-demo.html  ${(html.length / 1024).toFixed(0)} KB`);
