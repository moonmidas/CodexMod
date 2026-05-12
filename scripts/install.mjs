#!/usr/bin/env node
import { cpSync, existsSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { homedir, platform } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { spawnSync } from "node:child_process";

const scriptPath = fileURLToPath(import.meta.url);
const root = resolve(dirname(scriptPath), "..");

if (process.argv[1] && scriptPath === resolve(process.argv[1])) {
  main();
}

function main() {
  const app = process.env.CODEXMOD_CODEX_PATH || defaultCodexExecutable(platform());
  installBundledMod({ root, home: homedir(), modName: "codex-components.js" });
  installComponentsSkill({ root, codexHome: process.env.CODEX_HOME || join(homedir(), ".codex") });
  if (platform() === "darwin") {
    const launcher = installMacLauncherApp({ home: homedir(), sourceRoot: root, codexApp: app });
    try {
      installApplicationsApp({ appPath: launcher });
    } catch (error) {
      console.warn(`Could not install /Applications/CodexMod.app: ${error.message}`);
      console.warn(`You can still launch CodexMod from ${launcher}`);
    }
  }
  const reloaded = reloadRunningCodexMod();
  console.log("\nCodexMod + Codex Components installed.");
  if (reloaded) console.log("Reloaded the running CodexMod session.");
  if (platform() === "darwin") {
    console.log("Launch Codex through /Applications/CodexMod.app.");
    console.log("Terminal fallback:");
  } else {
    console.log("Launch Codex through CodexMod with:");
  }
  console.log(`  ${installScriptCommand({ root, app })}`);
}

export function defaultCodexExecutable(os = platform()) {
  if (os === "darwin") return "/Applications/Codex.app/Contents/MacOS/Codex";
  if (os === "win32") return "%LOCALAPPDATA%\\Programs\\Codex\\Codex.exe";
  return "codex";
}

export function userModTarget({ home = homedir(), modName }) {
  return join(home, ".codexmod", "mods", modName);
}

export function installBundledMod({ root, home = homedir(), modName }) {
  const source = join(root, "runtime", "mods", modName);
  if (!existsSync(source)) throw new Error(`Bundled mod not found: ${source}`);

  const target = userModTarget({ home, modName });
  mkdirSync(dirname(target), { recursive: true });
  rmSync(target, { force: true });
  cpSync(source, target);
  console.log(`Installed CodexMod mod -> ${target}`);
  return target;
}

export function installComponentsSkill({ root, codexHome = join(homedir(), ".codex") }) {
  const source = join(root, "skills", "codex-components");
  if (!existsSync(source)) throw new Error(`Codex Components skill not found: ${source}`);

  const target = join(codexHome, "skills", "codex-components");
  mkdirSync(dirname(target), { recursive: true });
  rmSync(target, { recursive: true, force: true });
  cpSync(source, target, { recursive: true });
  console.log(`Installed Codex Components skill -> ${target}`);
  return target;
}

export function installMacLauncherApp({
  home = homedir(),
  sourceRoot,
  codexApp = defaultCodexExecutable("darwin"),
  nodePath = process.execPath,
}) {
  const appPath = join(home, ".codexmod", "CodexMod.app");
  const contents = join(appPath, "Contents");
  const macos = join(contents, "MacOS");
  mkdirSync(macos, { recursive: true });

  writeFileSync(join(contents, "Info.plist"), launcherPlist(), "utf8");
  writeFileSync(join(macos, "CodexMod"), launcherScript({ sourceRoot, codexApp, nodePath, home }), {
    encoding: "utf8",
    mode: 0o755,
  });
  console.log(`Installed CodexMod launcher -> ${appPath}`);
  return appPath;
}

export function installApplicationsApp({
  appPath,
  applicationsDir = "/Applications",
  linkName = "CodexMod.app",
}) {
  const targetPath = join(applicationsDir, linkName);
  mkdirSync(applicationsDir, { recursive: true });
  rmSync(targetPath, { recursive: true, force: true });
  cpSync(appPath, targetPath, { recursive: true });
  console.log(`Installed Applications launcher -> ${targetPath}`);
  return targetPath;
}

export function installScriptCommand({ root, app }) {
  const quotedRoot = quoteShell(root);
  const quotedApp = quoteShell(app);
  return `cd ${quotedRoot} && npm start -- --app ${quotedApp}`;
}

export function reloadCommand({ root }) {
  return `cd ${quoteShell(root)} && npm run reload`;
}

function launcherScript({ sourceRoot, codexApp, nodePath, home }) {
  return `#!/usr/bin/env bash
set -euo pipefail
LOG=${quoteShell(join(home, ".codexmod", "launcher.log"))}
PIDFILE=${quoteShell(join(home, ".codexmod", "codexmod.pid"))}
mkdir -p "$(dirname "$LOG")"
echo "[$(date)] Starting CodexMod" >>"$LOG"
if [ -f "$PIDFILE" ]; then
  OLD_PID="$(cat "$PIDFILE" 2>/dev/null || true)"
  if [ -n "$OLD_PID" ] && kill -0 "$OLD_PID" 2>/dev/null; then
    echo "[$(date)] Stopping previous CodexMod pid $OLD_PID" >>"$LOG"
    kill "$OLD_PID" 2>/dev/null || true
  fi
fi
cd ${quoteShell(sourceRoot)}
export CODEXMOD_CODEX_PATH=${quoteShell(codexApp)}
nohup ${quoteShell(nodePath)} ${quoteShell(join(sourceRoot, "bin", "codexmod.js"))} --app "$CODEXMOD_CODEX_PATH" >>"$LOG" 2>&1 &
echo "[$(date)] CodexMod background pid $!" >>"$LOG"
echo "$!" > "$PIDFILE"
exit 0
`;
}

function launcherPlist() {
  return `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>CFBundleExecutable</key>
  <string>CodexMod</string>
  <key>CFBundleIdentifier</key>
  <string>com.codexmod.launcher</string>
  <key>CFBundleName</key>
  <string>CodexMod</string>
  <key>CFBundleDisplayName</key>
  <string>CodexMod</string>
  <key>CFBundlePackageType</key>
  <string>APPL</string>
  <key>CFBundleVersion</key>
  <string>0.2.1</string>
  <key>CFBundleShortVersionString</key>
  <string>0.2.1</string>
</dict>
</plist>
`;
}

function quoteShell(value) {
  return `"${String(value).replaceAll("\\", "\\\\").replaceAll('"', '\\"')}"`;
}

function run(command, args, options = {}) {
  const result = spawnSync(command, args, {
    cwd: options.cwd || root,
    env: options.env || process.env,
    stdio: "inherit",
  });
  if (result.status !== 0) {
    throw new Error(`${options.label || command} failed with exit code ${result.status}`);
  }
}

export { run };

function reloadRunningCodexMod() {
  for (let port = 9230; port <= 9240; port += 1) {
    const result = spawnSync(process.execPath, [join(root, "bin", "codexmod.js"), "reload", "--control-port", String(port)], {
      cwd: root,
      env: process.env,
      stdio: "ignore",
      timeout: 2000,
    });
    if (result.status === 0) return true;
  }
  return false;
}
