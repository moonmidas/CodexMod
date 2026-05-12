import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");

test("active project files no longer use retired launcher or source names", () => {
  const retiredSourceDir = ["twe", "aks"].join("");
  assert.equal(existsSync(join(root, retiredSourceDir)), false, "Codex Components source should live under mods/.");
  assert.equal(existsSync(join(root, "docs", "superpowers")), false, "Launch docs should not include local planning artifacts.");
  const privateAppMap = ["codex", "app", "map"].join("-");
  assert.equal(existsSync(join(root, "docs", `${privateAppMap}.md`)), false, "Launch docs should not include private app mapping notes.");

  const legacyPatterns = [
    {
      label: "retired launcher naming",
      pattern: new RegExp([
        ["Codex", "\\+\\+"].join(""),
        ["codex", "\\+\\+"].join(""),
        ["Codex", "Plus", "Plus"].join(""),
        ["codex", "pp"].join(""),
        ["codex", "plusplus"].join("-"),
      ].join("|"), "i"),
    },
    {
      label: "retired source naming",
      pattern: new RegExp(`\\b${retiredSourceDir}s?\\b|\\b${["TW", "EAK"].join("")}[A-Z0-9_]*\\b`, "i"),
    },
  ];
  const files = collectFiles([
    "CHANGELOG.md",
    "README.md",
    "install.sh",
    "package.json",
    "scripts",
    "src",
    "runtime",
    "mods",
    "skills",
    "docs/modding-api.md",
    "docs/risks-and-maintenance.md",
  ]);
  const offenders = [];

  for (const file of files) {
    const text = readFileSync(file, "utf8");
    for (const { label, pattern } of legacyPatterns) {
      if (pattern.test(text)) offenders.push(`${relative(root, file)} still mentions ${label}`);
    }
  }

  assert.deepEqual(offenders, []);
});

function collectFiles(paths) {
  return paths.flatMap((pathname) => {
    const absolute = join(root, pathname);
    if (!existsSync(absolute)) return [];
    if (statSync(absolute).isFile()) return shouldScan(absolute) ? [absolute] : [];
    return readdirSync(absolute, { withFileTypes: true }).flatMap((entry) => {
      const child = join(absolute, entry.name);
      if (entry.isDirectory()) return collectFiles([relative(root, child)]);
      return shouldScan(child) ? [child] : [];
    });
  });
}

function shouldScan(file) {
  if (file.endsWith("project-cleanup.test.mjs")) return false;
  return /\.(cjs|css|js|json|md|mjs|sh)$/.test(file);
}
