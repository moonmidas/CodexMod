#!/usr/bin/env node
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const sourcePath = join(root, "mods", "codex-components", "index.js");
const targetPath = join(root, "runtime", "mods", "codex-components.js");

const source = readFileSync(sourcePath, "utf8");
const output = `// Generated CodexMod adapter for Codex Components. Edit mods/codex-components/* and regenerate this file.
export default function setup(api) {
  const module = { exports: {} };
  const exports = module.exports;
  const process = { env: {} };
  const bridgeApi = {
    log: {
      info: (...args) => console.info("[Codex Components]", ...args),
      warn: (...args) => console.warn("[Codex Components]", ...args),
      error: (...args) => console.error("[Codex Components]", ...args),
    },
    settings: api.settings,
  };

${indent(source)}

  const componentsModule = module.exports;
  if (!componentsModule || typeof componentsModule.start !== "function") {
    throw new Error("Codex Components bundle did not expose a start(api) function");
  }
  componentsModule.start(bridgeApi);
  return () => {
    if (typeof componentsModule.stop === "function") componentsModule.stop();
  };
}
`;

mkdirSync(dirname(targetPath), { recursive: true });
writeFileSync(targetPath, output);
console.log(`Built CodexMod Components mod -> ${targetPath}`);

function indent(value) {
  return String(value).replaceAll("\n", "\n  ");
}
