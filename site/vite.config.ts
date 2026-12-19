import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import { viteSingleFile } from "vite-plugin-singlefile";
import type { Plugin } from "vite";

// Puts the main stylesheet inside index.html, so the first paint doesn't wait for a second download.
// (CSP already allows inline styles; scripts stay external.)
function inlineMainCss(): Plugin {
  return {
    name: "urithi-inline-main-css",
    apply: "build",
    enforce: "post",
    generateBundle(_, bundle) {
      const html = Object.values(bundle).find((f) => f.type === "asset" && f.fileName === "index.html");
      if (!html || html.type !== "asset") return;
      let source = String(html.source);
      for (const [name, file] of Object.entries(bundle)) {
        if (file.type !== "asset" || !name.endsWith(".css")) continue;
        const tag = new RegExp(`<link rel="stylesheet"[^>]*href="/${name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}"[^>]*>`);
        if (!tag.test(source)) continue;
        source = source.replace(tag, () => `<style>${String(file.source)}</style>`);
        delete bundle[name];
      }
      html.source = source;
    },
  };
}

// Two builds from the same source:
//  - `npm run build` (default, deployed on Vercel): separate, cache-forever files. Visitors download only
//    what the page they open needs: the Latin font subset, the home page code, and photos as they scroll.
//  - `npm run build:single` (mode "single"): one self-contained HTML file with everything inlined, for the
//    hosted Claude artifact and for sharing offline. Written to dist-single/.
export default defineConfig(({ mode }) =>
  mode === "single"
    ? {
        plugins: [react(), tailwindcss(), viteSingleFile()],
        build: { assetsInlineLimit: 100_000_000, outDir: "dist-single" },
      }
    : {
        plugins: [react(), tailwindcss(), inlineMainCss()],
        build: { outDir: "dist", assetsInlineLimit: 4096, cssCodeSplit: true },
      },
);
