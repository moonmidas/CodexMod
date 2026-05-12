const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const { join } = require("node:path");
const test = require("node:test");
const vm = require("node:vm");
const { JSDOM } = require("jsdom");

test("CodexMod settings restores the native settings panel when a native tab is clicked", async () => {
  const dom = new JSDOM(`<!doctype html><html><body>
    <nav aria-label="Settings">
      <div>
        <button type="button" aria-label="General">
          <div class="flex min-w-0 items-center text-base gap-2 flex-1 text-token-foreground">
            <span>General</span>
          </div>
        </button>
        <button type="button" aria-label="Appearance">
          <div class="flex min-w-0 items-center text-base gap-2 flex-1 text-token-foreground">
            <span>Appearance</span>
          </div>
        </button>
      </div>
    </nav>
    <main class="main-surface">
      <div class="scrollbar-stable">
        <div class="mx-auto flex w-full flex-col max-w-2xl">
          <h1>General</h1>
          <p>Native General Settings</p>
        </div>
      </div>
    </main>
  </body></html>`, {
    url: "app://-/index.html?hostId=local",
    pretendToBeVisual: true,
  });
  const context = {
    window: dom.window,
    document: dom.window.document,
    MutationObserver: dom.window.MutationObserver,
    PointerEvent: dom.window.PointerEvent,
    MouseEvent: dom.window.MouseEvent,
    setTimeout,
    clearTimeout,
    structuredClone,
    console,
  };
  context.window.console = console;
  context.window.setTimeout = setTimeout;
  context.window.clearTimeout = clearTimeout;

  const runtimePath = join(__dirname, "codexmod-runtime.js");
  new vm.Script(readFileSync(runtimePath, "utf8"), { filename: runtimePath }).runInNewContext(context);

  await context.window.CodexModRuntime.install({
    baseCss: "",
    config: { dev: {}, ui: {} },
    control: {},
    mods: [],
    paths: { userModsDir: "/Users/test/.codexmod/mods" },
  });

  const codexModTab = context.document.querySelector("[data-codexmod-native-settings-nav]");
  assert.ok(codexModTab);
  codexModTab.dispatchEvent(new dom.window.MouseEvent("click", { bubbles: true, cancelable: true }));
  assert.match(context.document.body.textContent, /CodexMod/);
  assert.doesNotMatch(context.document.querySelector(".main-surface").textContent, /Native General Settings/);

  const generalTab = context.document.querySelector('nav[aria-label="Settings"] button[aria-label="General"]');
  generalTab.dispatchEvent(new dom.window.MouseEvent("click", { bubbles: true, cancelable: true }));

  assert.match(context.document.querySelector(".main-surface").textContent, /Native General Settings/);
  assert.doesNotMatch(context.document.querySelector(".main-surface").textContent, /Load and manage mods/);
});

test("CodexMod native settings use owned row primitives for built-in sections", async () => {
  const { context, dom } = await installRuntimeInSettingsDom({
    mods: [
      {
        name: "codex-components.js",
        url: "app://codexmod/mods/codex-components.js",
        setup() {},
      },
      {
        name: "command-palette.js",
        url: "app://codexmod/mods/command-palette.js",
        setup() {},
      },
    ],
  });

  await openCodexModSettings(context, dom);

  const root = context.document.querySelector(".codexmod-native-settings-root");
  assert.ok(root);
  assert.equal(
    root.querySelectorAll(
      ".codexmod-kv, .codexmod-settings-actions, .codexmod-mod-row, .codexmod-switch, .codexmod-settings-panel",
    ).length,
    0,
  );

  assert.ok(root.querySelector('[data-settings-row="loader-loaded-mods"] .codexmod-native-settings-value'));
  assert.match(
    root.querySelector('[data-settings-row="loader-reload"] .codexmod-native-settings-description').textContent,
    /Reload enabled mods/,
  );
  assert.match(
    root.querySelector('[data-settings-row="mod-codex-components-js"] .codexmod-native-settings-description')
      .textContent,
    /Loaded/,
  );
  assert.ok(root.querySelector('[data-settings-row="dev-live-reload"] .codexmod-native-settings-switch'));
});

test("fallback settings are isolated from native settings panel classes", async () => {
  const dom = new JSDOM("<!doctype html><html><body></body></html>", {
    url: "app://-/index.html?hostId=local",
    pretendToBeVisual: true,
  });
  const context = createRuntimeContext(dom);
  installRuntimeScript(context);

  await context.window.CodexModRuntime.install({
    baseCss: "",
    config: { dev: {}, ui: {} },
    control: {},
    mods: [],
    paths: { userModsDir: "/Users/test/.codexmod/mods" },
  });
  context.window.CodexMod.openSettings();
  await waitFor(() => context.document.querySelector(".codexmod-settings-overlay"), 5000);

  const overlay = context.document.querySelector(".codexmod-settings-overlay");
  assert.ok(overlay.querySelector(".codexmod-fallback-settings"));
  assert.equal(overlay.querySelectorAll(".codexmod-settings-panel").length, 0);
});

async function installRuntimeInSettingsDom(payload = {}) {
  const dom = new JSDOM(`<!doctype html><html><body>
    <nav aria-label="Settings">
      <div>
        <button type="button" aria-label="General">
          <div class="flex min-w-0 items-center text-base gap-2 flex-1 text-token-foreground">
            <span>General</span>
          </div>
        </button>
      </div>
    </nav>
    <main class="main-surface">
      <div class="scrollbar-stable">
        <div class="mx-auto flex w-full flex-col max-w-2xl">
          <h1>General</h1>
          <p>Native General Settings</p>
        </div>
      </div>
    </main>
  </body></html>`, {
    url: "app://-/index.html?hostId=local",
    pretendToBeVisual: true,
  });
  const context = createRuntimeContext(dom);
  installRuntimeScript(context);
  await context.window.CodexModRuntime.install({
    baseCss: "",
    config: { dev: {}, ui: {} },
    control: {},
    mods: [],
    paths: { userModsDir: "/Users/test/.codexmod/mods" },
    ...payload,
  });
  return { context, dom };
}

function createRuntimeContext(dom) {
  const context = {
    window: dom.window,
    document: dom.window.document,
    MutationObserver: dom.window.MutationObserver,
    PointerEvent: dom.window.PointerEvent,
    MouseEvent: dom.window.MouseEvent,
    setTimeout,
    clearTimeout,
    structuredClone,
    console,
  };
  context.window.console = console;
  context.window.setTimeout = setTimeout;
  context.window.clearTimeout = clearTimeout;
  return context;
}

function installRuntimeScript(context) {
  const runtimePath = join(__dirname, "codexmod-runtime.js");
  new vm.Script(readFileSync(runtimePath, "utf8"), { filename: runtimePath }).runInNewContext(context);
}

async function openCodexModSettings(context, dom) {
  const codexModTab = context.document.querySelector("[data-codexmod-native-settings-nav]");
  assert.ok(codexModTab);
  codexModTab.dispatchEvent(new dom.window.MouseEvent("click", { bubbles: true, cancelable: true }));
  await waitFor(() => context.document.querySelector('[data-settings-row="loader-loaded-mods"]'));
}

async function waitFor(read, timeoutMs = 3000) {
  const deadline = Date.now() + timeoutMs;
  let lastValue;
  do {
    lastValue = read();
    if (lastValue) {
      return lastValue;
    }
    await new Promise((resolve) => setTimeout(resolve, 25));
  } while (Date.now() < deadline);
  return lastValue;
}
