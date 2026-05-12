import { existsSync, lstatSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import assert from "node:assert/strict";

import {
  defaultCodexExecutable,
  installApplicationsApp,
  installBundledMod,
  installMacLauncherApp,
  installComponentsSkill,
  reloadCommand,
  installScriptCommand,
  userModTarget,
} from "./install.mjs";

test("installer exposes a CodexMod launch command instead of a patch command", () => {
  const command = installScriptCommand({ root: "/repo", app: "/Applications/Codex.app/Contents/MacOS/Codex" });

  assert.match(command, /npm start/);
  assert.match(command, /--app "\/Applications\/Codex\.app\/Contents\/MacOS\/Codex"/);
  assert.doesNotMatch(command, /codesign|app\.asar/i);
});

test("default macOS Codex executable points at the official app binary", () => {
  assert.equal(defaultCodexExecutable("darwin"), "/Applications/Codex.app/Contents/MacOS/Codex");
});

test("installer exposes a hot reload command for running CodexMod sessions", () => {
  const command = reloadCommand({ root: "/repo" });

  assert.match(command, /npm run reload/);
  assert.doesNotMatch(command, /open \/Applications|pkill|kill|Codex\.app/);
});

test("bundled Codex Components installs as the first CodexMod user mod", () => {
  const root = mkdtempSync(join(tmpdir(), "codexmod-install-"));
  const home = join(root, "home");
  try {
    mkdirSync(join(root, "runtime", "mods"), { recursive: true });
    writeFileSync(join(root, "runtime", "mods", "codex-components.js"), "export default function setup() {}\n");

    const target = installBundledMod({
      root,
      home,
      modName: "codex-components.js",
    });

    assert.equal(target, join(home, ".codexmod", "mods", "codex-components.js"));
    assert.equal(existsSync(target), true);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("Codex Components skill installs into CODEX_HOME-compatible skill path", () => {
  const root = mkdtempSync(join(tmpdir(), "codexmod-install-"));
  const codexHome = join(root, ".codex");
  try {
    mkdirSync(join(root, "skills", "codex-components"), { recursive: true });
    writeFileSync(join(root, "skills", "codex-components", "SKILL.md"), "# Codex Components\n");

    const target = installComponentsSkill({ root, codexHome });

    assert.equal(target, join(codexHome, "skills", "codex-components"));
    assert.equal(existsSync(join(target, "SKILL.md")), true);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("user mod target keeps CodexMod files outside the app bundle", () => {
  const target = userModTarget({ home: "/Users/example", modName: "codex-components.js" });

  assert.equal(target, "/Users/example/.codexmod/mods/codex-components.js");
  assert.doesNotMatch(target, /Applications|Codex\.app/);
});

test("installer creates a macOS CodexMod.app launcher bundle", () => {
  const root = mkdtempSync(join(tmpdir(), "codexmod-install-"));
  const home = join(root, "home");
  try {
    const appPath = installMacLauncherApp({
      home,
      sourceRoot: "/Users/example/.codexmod/source",
      codexApp: "/Applications/Codex.app/Contents/MacOS/Codex",
      nodePath: "/usr/local/bin/node",
    });
    const executable = join(appPath, "Contents", "MacOS", "CodexMod");
    const plist = join(appPath, "Contents", "Info.plist");

    assert.equal(appPath, join(home, ".codexmod", "CodexMod.app"));
    assert.equal(existsSync(executable), true);
    assert.equal(existsSync(plist), true);
    assert.match(readFileSync(executable, "utf8"), /\/usr\/local\/bin\/node/);
    assert.match(readFileSync(executable, "utf8"), /bin\/codexmod\.js/);
    assert.match(readFileSync(executable, "utf8"), /launcher\.log/);
    assert.match(readFileSync(executable, "utf8"), /nohup/);
    assert.doesNotMatch(readFileSync(executable, "utf8"), /npm start/);
    assert.match(readFileSync(plist, "utf8"), /CodexMod/);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("installer copies a real CodexMod.app bundle into an Applications directory", () => {
  const root = mkdtempSync(join(tmpdir(), "codexmod-install-"));
  try {
    const appPath = join(root, "home", ".codexmod", "CodexMod.app");
    const applicationsDir = join(root, "Applications");
    mkdirSync(join(appPath, "Contents", "MacOS"), { recursive: true });
    writeFileSync(join(appPath, "Contents", "Info.plist"), "<plist><string>CodexMod</string></plist>");
    writeFileSync(join(appPath, "Contents", "MacOS", "CodexMod"), "#!/usr/bin/env bash\n");

    const targetPath = installApplicationsApp({ appPath, applicationsDir });

    assert.equal(targetPath, join(applicationsDir, "CodexMod.app"));
    assert.equal(lstatSync(targetPath).isSymbolicLink(), false);
    assert.equal(existsSync(join(targetPath, "Contents", "Info.plist")), true);
    assert.equal(existsSync(join(targetPath, "Contents", "MacOS", "CodexMod")), true);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
