import * as esbuild from "esbuild";
import { copyFileSync, mkdirSync, existsSync } from "node:fs";
import { resolve } from "node:path";

if (!existsSync("packages/extension/dist")) {
  mkdirSync("packages/extension/dist", { recursive: true });
}

if (!existsSync("packages/desktop/dist")) {
  mkdirSync("packages/desktop/dist", { recursive: true });
}

if (!existsSync("packages/core/dist")) {
  mkdirSync("packages/core/dist", { recursive: true });
}

copyFileSync(
  resolve("packages/extension/src/ui/popup.html"),
  resolve("packages/extension/dist/popup.html")
);

await esbuild.build({
  entryPoints: ["packages/core/src/index.ts"],
  bundle: true,
  format: "esm",
  outfile: "packages/core/dist/index.js",
  sourcemap: false
});

await esbuild.build({
  entryPoints: ["packages/extension/src/background.ts"],
  bundle: true,
  format: "iife",
  outfile: "packages/extension/dist/background.js",
  sourcemap: false
});

await esbuild.build({
  entryPoints: ["packages/extension/src/content.ts"],
  bundle: true,
  format: "iife",
  outfile: "packages/extension/dist/content.js",
  sourcemap: false
});

await esbuild.build({
  entryPoints: ["packages/extension/src/ui/popup.ts"],
  bundle: true,
  format: "iife",
  outfile: "packages/extension/dist/popup.js",
  sourcemap: false
});

await esbuild.build({
  entryPoints: ["packages/desktop/src/index.ts"],
  bundle: true,
  platform: "node",
  format: "esm",
  external: ["ws"],
  outfile: "packages/desktop/dist/index.js",
  sourcemap: false
});