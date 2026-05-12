(() => {
  const RUNTIME_VERSION = "0.2.2";
  if (window.CodexMod?.dispose) {
    try {
      window.CodexMod.dispose();
    } catch (error) {
      console.warn("[CodexMod] dispose before runtime upgrade failed:", error);
    }
  }

  const state = {
    version: RUNTIME_VERSION,
    mods: new Map(),
    commands: new Map(),
    componentTypes: new Map(),
    outputHooks: new Set(),
    disposers: [],
    palette: null,
    settings: null,
    settingsPages: new Map(),
    settingsSections: new Map(),
    nativeSettingsActive: false,
    nativeSettingsRestore: null,
    payload: null,
    controlBaseUrl: ""
  };

  function log(level, ...args) {
    console[level]("[CodexMod]", ...args);
  }

  function safe(fn, label) {
    try {
      return fn();
    } catch (error) {
      log("warn", `${label} failed:`, error);
      return undefined;
    }
  }

  function injectStyle(id, css) {
    let style = document.getElementById(id);
    if (!style) {
      style = document.createElement("style");
      style.id = id;
      document.head.appendChild(style);
    }
    style.textContent = css;
  }

  function createApi(modName) {
    return {
      version: state.version,
      modName,
      domReady,
      injectStyle: (id, css) => injectStyle(`codexmod-${modName}-${id}`, css),
      notify: (message, options = {}) => notify(message, options),
      requestControl,
      settings: createSettingsApi(modName),
      reload: () => reloadCodexMod(),
      openSettings,
      openDevTools,
      getConfig: () => structuredClone(state.payload?.config || {}),
      setConfig: (config) => saveConfig(config),
      listMods: () => requestControl("/mods").then((result) => result.mods || []),
      registerCommand(command) {
        if (!command?.id || !command?.title || typeof command.run !== "function") {
          throw new Error("registerCommand requires { id, title, run }");
        }
        const id = `${modName}:${command.id}`;
        state.commands.set(id, { ...command, id, modName });
        refreshPalette();
        return () => {
          state.commands.delete(id);
          refreshPalette();
        };
      },
      registerComponentType(type, factory) {
        if (!type || typeof factory !== "function") {
          throw new Error("registerComponentType requires a type string and factory function");
        }
        state.componentTypes.set(type, { modName, factory });
        return () => state.componentTypes.delete(type);
      },
      renderComponent(target, descriptor) {
        const registration = state.componentTypes.get(descriptor?.type);
        if (!registration) throw new Error(`Unknown CodexMod component type: ${descriptor?.type}`);
        return registration.factory(target, descriptor.props || {}, descriptor);
      },
      hookOutputRendering(handler) {
        if (typeof handler !== "function") throw new Error("hookOutputRendering requires a function");
        state.outputHooks.add(handler);
        return () => state.outputHooks.delete(handler);
      },
      observe(selector, callback, options = {}) {
        return observe(selector, callback, options);
      },
      getCommands() {
        return [...state.commands.values()];
      },
      openPalette,
      closePalette
    };
  }

  function createSettingsApi(modName) {
    return {
      registerPage(page) {
        if (!page?.id || !page?.title || !isSettingsRenderable(page)) {
          throw new Error("settings.registerPage requires { id, title, render|sections|rows }");
        }
        const id = `${modName}:${page.id}`;
        state.settingsPages.set(id, { ...page, id, modName });
        refreshSettings();
        return {
          unregister() {
            state.settingsPages.delete(id);
            refreshSettings();
          }
        };
      },
      register(section) {
        if (!section?.id || !section?.title || !isSettingsRenderable(section)) {
          throw new Error("settings.register requires { id, title, render|sections|rows }");
        }
        const id = `${modName}:${section.id}`;
        state.settingsSections.set(id, { ...section, id, modName });
        refreshSettings();
        return {
          unregister() {
            state.settingsSections.delete(id);
            refreshSettings();
          }
        };
      },
      refresh: refreshSettings
    };
  }

  function isSettingsRenderable(entry) {
    return typeof entry.render === "function" || Array.isArray(entry.sections) || typeof entry.sections === "function" || Array.isArray(entry.rows) || typeof entry.rows === "function";
  }

  async function requestControl(path, options = {}) {
    if (!state.controlBaseUrl) throw new Error("CodexMod control server is unavailable");
    const response = await fetch(`${state.controlBaseUrl}${path}`, {
      method: options.method || "GET",
      headers: { "content-type": "application/json" },
      body: options.body ? JSON.stringify(options.body) : undefined
    });
    const body = await response.json();
    if (!response.ok || body.ok === false) throw new Error(body.error || `Request failed: ${path}`);
    return body;
  }

  function domReady() {
    if (document.readyState !== "loading") return Promise.resolve();
    return new Promise((resolve) => document.addEventListener("DOMContentLoaded", resolve, { once: true }));
  }

  function notify(message, options = {}) {
    if (state.payload?.config?.dev?.showToasts === false && !options.force) return;
    document.querySelectorAll(".codexmod-toast").forEach((toast) => {
      if (toast.textContent === message) toast.remove();
    });
    const host = document.createElement("div");
    host.className = `codexmod-toast codexmod-toast-${options.tone || "info"}`;
    host.textContent = message;
    document.body.appendChild(host);
    requestAnimationFrame(() => host.classList.add("is-visible"));
    setTimeout(() => {
      host.classList.remove("is-visible");
      setTimeout(() => host.remove(), 160);
    }, options.duration || 2600);
  }

  function ensureSettings() {
    if (state.settings) return state.settings;

    const overlay = document.createElement("div");
    overlay.className = "codexmod-settings-overlay";
    overlay.innerHTML = `
      <div class="codexmod-fallback-settings" role="dialog" aria-modal="true" aria-label="CodexMod settings">
        <header class="codexmod-fallback-settings-header">
          <div>
            <h2>CodexMod</h2>
            <p>Load and manage mods for Codex.</p>
          </div>
          <button type="button" class="codexmod-icon-button" data-action="close" aria-label="Close">×</button>
        </header>
        <section class="codexmod-fallback-settings-body">
          <div class="codexmod-builtin-settings" data-field="builtinSettings"></div>
          <div class="codexmod-extension-settings" data-field="extensionSettings"></div>
        </section>
      </div>`;
    document.body.appendChild(overlay);

    overlay.addEventListener("click", (event) => {
      if (event.target === overlay || event.target.dataset.action === "close") closeSettings();
    });

    state.settings = { overlay };
    state.disposers.push(() => overlay.remove());
    return state.settings;
  }

  function createUpdatedConfig(mutator) {
    const current = structuredClone(state.payload?.config || {});
    current.dev ||= {};
    current.ui ||= {};
    mutator(current);
    return current;
  }

  async function refreshSettings() {
    if (state.nativeSettingsActive) renderNativeSettingsPage();
    if (!state.settings) return;
    const settings = ensureSettings();
    await renderSettingsFields(settings.overlay);
  }

  async function renderSettingsFields(root) {
    if (!root) return;
    const config = state.payload?.config || {};
    const loadedMods = [...state.mods.keys()];
    const installed = await requestControl("/mods")
      .then((result) => normalizeInstalledMods(result.mods, loadedMods))
      .catch(() => loadedMods);
    const enabled = Array.isArray(config.enabledMods) ? new Set(config.enabledMods) : null;

    const builtInSettingsRoot = root.querySelector('[data-field="builtinSettings"]');
    if (builtInSettingsRoot) {
      builtInSettingsRoot.replaceChildren();
      const entry = { id: "codexmod", modName: "codexmod", title: "CodexMod" };
      buildBuiltInSettingsSections({ config, enabled, installed, loadedMods })
        .forEach((section) => renderNativeSettingsSection(builtInSettingsRoot, section, entry));
    }

    renderExtensionSettings(root.querySelector('[data-field="extensionSettings"]'));
  }

  function normalizeInstalledMods(mods, fallback) {
    const source = Array.isArray(mods) && mods.length ? mods : fallback;
    return [...new Set(source
      .map((mod) => (typeof mod === "string" ? mod : mod?.name || mod?.file || mod?.id || ""))
      .filter(Boolean))];
  }

  function buildBuiltInSettingsSections({ config, enabled, installed, loadedMods }) {
    const userModsDir = state.payload?.paths?.userModsDir || "";
    const modRows = installed.map((modName) => {
      const loaded = loadedMods.includes(modName);
      return {
        type: "toggle",
        id: settingsRowId("mod", modName),
        title: modName,
        description: loaded ? "Loaded" : "Installed, disabled",
        checked: !enabled || enabled.has(modName),
        onChange: (checked) => toggleMod(modName, checked)
      };
    });

    if (!modRows.length) {
      modRows.push({
        id: "mods-empty",
        title: "No mods installed",
        description: userModsDir ? `Add .js mods to ${userModsDir}.` : "Add .js mods to your CodexMod mods folder."
      });
    }

    return [
      {
        id: "loader",
        title: "Mod Loader",
        rows: [
          {
            id: "loader-loaded-mods",
            title: "Loaded mods",
            description: "Mods currently active in this Codex window.",
            value: String(loadedMods.length)
          },
          {
            id: "loader-mod-folder",
            title: "Mod folder",
            description: userModsDir || "No mod folder resolved."
          },
          {
            type: "button",
            id: "loader-reload",
            title: "Reload mods",
            description: "Reload enabled mods in this Codex window without opening another app.",
            label: "Reload",
            onClick: reloadCodexMod
          }
        ]
      },
      {
        id: "installed-mods",
        title: "Installed Mods",
        rows: modRows
      },
      {
        id: "developer",
        title: "Developer Options",
        rows: [
          {
            type: "toggle",
            id: "dev-live-reload",
            title: "Live reload changed files",
            description: "Watch runtime and mod files, then reload changed code without opening a second Codex window.",
            checked: config.dev?.liveReload !== false,
            onChange: (checked) => saveConfig(createUpdatedConfig((draft) => {
              draft.dev.liveReload = checked;
            }))
          },
          {
            type: "toggle",
            id: "dev-show-toasts",
            title: "Show runtime toasts",
            description: "Show brief CodexMod status messages while loading and reloading mods.",
            checked: config.dev?.showToasts !== false,
            onChange: (checked) => saveConfig(createUpdatedConfig((draft) => {
              draft.dev.showToasts = checked;
            }))
          },
          {
            type: "button",
            id: "dev-devtools",
            title: "Renderer DevTools",
            description: "Open Chromium DevTools for the current Codex window.",
            label: "Open",
            onClick: openDevTools
          }
        ]
      }
    ];
  }

  function settingsRowId(prefix, value) {
    const slug = String(value)
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "");
    return `${prefix}-${slug || "item"}`;
  }

  function renderExtensionSettings(root) {
    if (!root) return;
    root.replaceChildren();
    const entries = [...state.settingsPages.values(), ...state.settingsSections.values()]
      .sort((a, b) => (a.title || "").localeCompare(b.title || ""));

    if (!entries.length) {
      return;
    }

    entries.forEach((entry) => {
      if (hasNativeSettingsSchema(entry)) {
        renderNativeSettingsEntry(root, entry);
        return;
      }

      renderLegacySettingsEntry(root, entry);
    });
  }

  function hasNativeSettingsSchema(entry) {
    return Array.isArray(entry.sections) || typeof entry.sections === "function" || Array.isArray(entry.rows) || typeof entry.rows === "function";
  }

  function renderNativeSettingsEntry(root, entry) {
    const sections = resolveSettingsSections(entry);
    sections.forEach((section) => renderNativeSettingsSection(root, section, entry));
  }

  function resolveSettingsSections(entry) {
    const api = createApi(entry.modName);
    let sections = typeof entry.sections === "function" ? safe(() => entry.sections(api), `settings sections ${entry.id}`) : entry.sections;
    if (!sections) {
      const rows = typeof entry.rows === "function" ? safe(() => entry.rows(api), `settings rows ${entry.id}`) : entry.rows;
      sections = [{ title: entry.title, description: entry.description, rows }];
    }
    return Array.isArray(sections) ? sections.filter(Boolean) : [];
  }

  function renderNativeSettingsSection(root, section, entry) {
    const rows = typeof section.rows === "function" ? safe(() => section.rows(createApi(entry.modName)), `settings rows ${entry.id}:${section.id || section.title}`) : section.rows;
    if (!Array.isArray(rows) || !rows.length) return;

    const wrap = document.createElement("section");
    wrap.className = "codexmod-settings-group";
    if (section.id) wrap.dataset.settingsSection = section.id;

    const title = document.createElement("h3");
    title.textContent = section.title || entry.title;
    wrap.appendChild(title);

    if (section.description) {
      const description = document.createElement("p");
      description.className = "codexmod-settings-group-description";
      description.textContent = resolveSettingsValue(section.description, entry);
      wrap.appendChild(description);
    }

    const card = document.createElement("div");
    card.className = "codexmod-settings-card codexmod-native-settings-card";
    rows.filter(Boolean).forEach((row) => card.appendChild(renderNativeSettingsRow(row, entry)));
    wrap.appendChild(card);
    root.appendChild(wrap);
  }

  function renderNativeSettingsRow(row, entry) {
    const tagName = row.type === "toggle" ? "label" : "div";
    const item = document.createElement(tagName);
    item.className = "codexmod-native-settings-row";
    if (row.id) item.dataset.settingsRow = row.id;

    const copy = document.createElement("span");
    copy.className = "codexmod-native-settings-copy";

    const title = document.createElement("span");
    title.className = "codexmod-native-settings-title";
    title.textContent = resolveSettingsValue(row.title, entry) || "";
    copy.appendChild(title);

    const descriptionValue = resolveSettingsValue(row.description, entry);
    if (descriptionValue) {
      const description = document.createElement("span");
      description.className = "codexmod-native-settings-description";
      description.textContent = descriptionValue;
      copy.appendChild(description);
    }

    item.appendChild(copy);

    const accessory = renderNativeSettingsAccessory(row, entry);
    if (accessory) item.appendChild(accessory);
    return item;
  }

  function renderNativeSettingsAccessory(row, entry) {
    if (row.type === "toggle") {
      const input = document.createElement("input");
      input.type = "checkbox";
      input.className = "codexmod-native-settings-switch";
      input.checked = Boolean(resolveSettingsValue(row.checked ?? row.value, entry));
      input.addEventListener("change", () => {
        runSettingsHandler(() => {
          const api = createApi(entry.modName);
          const updates = [];
          if (typeof row.onChange === "function") updates.push(row.onChange(input.checked, api));
          if (typeof row.set === "function") updates.push(row.set(input.checked, api));
          return Promise.all(updates);
        }, `settings toggle ${entry.id}:${row.id || row.title}`);
      });
      return input;
    }

    if (row.type === "button" || row.type === "action") {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "codexmod-native-settings-button";
      button.textContent = resolveSettingsValue(row.label, entry) || "Open";
      button.addEventListener("click", () => {
        runSettingsHandler(() => {
          const api = createApi(entry.modName);
          const updates = [];
          if (typeof row.onClick === "function") updates.push(row.onClick(api));
          if (typeof row.run === "function") updates.push(row.run(api));
          return Promise.all(updates);
        }, `settings action ${entry.id}:${row.id || row.title}`);
      });
      return button;
    }

    const value = resolveSettingsValue(row.value ?? row.status, entry);
    if (value === undefined || value === null || value === "") return null;
    const accessory = document.createElement("span");
    accessory.className = "codexmod-native-settings-value";
    accessory.textContent = String(value);
    return accessory;
  }

  function runSettingsHandler(callback, label) {
    const result = safe(callback, label);
    if (result && typeof result.then === "function") {
      result.catch((error) => log("warn", `${label} failed:`, error));
    }
  }

  function resolveSettingsValue(value, entry) {
    if (typeof value !== "function") return value;
    return safe(() => value(createApi(entry.modName)), `settings value ${entry.id}`);
  }

  function renderLegacySettingsEntry(root, entry) {
    const panel = document.createElement("section");
    panel.className = "codexmod-extension-settings-page";
    const header = document.createElement("header");
    header.innerHTML = "<h4></h4><small></small>";
    header.querySelector("h4").textContent = entry.title;
    header.querySelector("small").textContent = entry.modName;
    const body = document.createElement("div");
    body.className = "codexmod-extension-settings-body";
    panel.append(header, body);
    root.appendChild(panel);
    safe(() => entry.render(body, createApi(entry.modName)), `settings ${entry.id}`);
  }

  function openSettings() {
    openNativeSettings();
  }

  function closeSettings() {
    if (state.settings) state.settings.overlay.classList.remove("is-open");
  }

  async function saveConfig(config) {
    await requestControl("/config", { method: "POST", body: { config } });
    state.payload.config = config;
    notify("CodexMod settings saved");
  }

  async function toggleMod(modName, enabled) {
    const installed = await requestControl("/mods").then((result) => result.mods || []);
    const config = createUpdatedConfig((draft) => {
      const current = Array.isArray(draft.enabledMods) ? new Set(draft.enabledMods) : new Set(installed);
      if (enabled) current.add(modName);
      else current.delete(modName);
      draft.enabledMods = [...current].sort();
    });
    await saveConfig(config);
  }

  async function reloadCodexMod() {
    await requestControl("/reload", { method: "POST" });
    notify("CodexMod reloaded", { force: true });
  }

  function installNativeSettingsIntegration() {
    const sync = () => {
      installNativeSettingsNavItem();
      if (state.nativeSettingsActive && !nativeSettingsContentRoot()) {
        state.nativeSettingsActive = false;
        state.nativeSettingsRestore = null;
      }
    };
    sync();
    const observer = new MutationObserver(sync);
    observer.observe(document.documentElement, { childList: true, subtree: true });
    document.addEventListener("click", restoreNativeSettingsOnNativeTabClick, true);
    state.disposers.push(() => observer.disconnect());
    state.disposers.push(() => document.removeEventListener("click", restoreNativeSettingsOnNativeTabClick, true));
  }

  function installNativeSettingsNavItem() {
    const nav = document.querySelector('nav[aria-label="Settings"]');
    if (!nav || nav.querySelector("[data-codexmod-native-settings-nav]")) return;
    const firstButton = nav.querySelector("button");
    if (!firstButton) return;
    const item = firstButton.cloneNode(true);
    item.dataset.codexmodNativeSettingsNav = "true";
    item.setAttribute("aria-label", "CodexMod");
    item.removeAttribute("aria-current");
    item.classList.remove("bg-token-list-hover-background");
    item.replaceChildren(nativeSettingsNavContent());
    item.addEventListener("click", (event) => {
      event.preventDefault();
      event.stopPropagation();
      renderNativeSettingsPage();
    });
    const navList = firstButton.parentElement || nav;
    navList.appendChild(item);
  }

  function nativeSettingsNavContent() {
    const inner = document.createElement("div");
    inner.className = "flex min-w-0 items-center text-base gap-2 flex-1 text-token-foreground";
    inner.innerHTML = `
      <svg width="20" height="20" viewBox="0 0 20 20" fill="none" xmlns="http://www.w3.org/2000/svg" class="icon-sm inline-block align-middle" aria-hidden="true">
        <path d="M4.583 3.25h4.334c.736 0 1.333.597 1.333 1.333v4.334c0 .736-.597 1.333-1.333 1.333H4.583A1.333 1.333 0 0 1 3.25 8.917V4.583c0-.736.597-1.333 1.333-1.333Zm0 1.33a.003.003 0 0 0-.003.003v4.334c0 .002.001.003.003.003h4.334a.003.003 0 0 0 .003-.003V4.583a.003.003 0 0 0-.003-.003H4.583Z" fill="currentColor"></path>
        <path d="M11.083 3.25h4.334c.736 0 1.333.597 1.333 1.333v4.334c0 .736-.597 1.333-1.333 1.333h-4.334A1.333 1.333 0 0 1 9.75 8.917V4.583c0-.736.597-1.333 1.333-1.333Zm0 1.33a.003.003 0 0 0-.003.003v4.334c0 .002.001.003.003.003h4.334a.003.003 0 0 0 .003-.003V4.583a.003.003 0 0 0-.003-.003h-4.334Z" fill="currentColor"></path>
        <path d="M4.583 9.75h4.334c.736 0 1.333.597 1.333 1.333v4.334c0 .736-.597 1.333-1.333 1.333H4.583a1.333 1.333 0 0 1-1.333-1.333v-4.334c0-.736.597-1.333 1.333-1.333Zm0 1.33a.003.003 0 0 0-.003.003v4.334c0 .002.001.003.003.003h4.334a.003.003 0 0 0 .003-.003v-4.334a.003.003 0 0 0-.003-.003H4.583Z" fill="currentColor"></path>
        <path d="M13.25 9.75c.367 0 .665.298.665.665v1.67h1.67a.665.665 0 1 1 0 1.33h-1.67v1.67a.665.665 0 1 1-1.33 0v-1.67h-1.67a.665.665 0 1 1 0-1.33h1.67v-1.67c0-.367.298-.665.665-.665Z" fill="currentColor"></path>
      </svg>
      <span class="truncate">CodexMod</span>`;
    return inner;
  }

  function nativeSettingsContentRoot() {
    return document.querySelector(".main-surface .scrollbar-stable > .mx-auto");
  }

  function renderNativeSettingsPage() {
    installNativeSettingsNavItem();
    const root = nativeSettingsContentRoot();
    if (!root) return false;
    state.nativeSettingsActive = true;
    preserveNativeSettingsPage(root);
    markNativeSettingsNavActive();
    root.classList.add("codexmod-native-settings-root");
    root.replaceChildren(nativeSettingsHeader(), nativeSettingsBody());
    renderSettingsFields(root);
    return true;
  }

  function preserveNativeSettingsPage(root) {
    if (state.nativeSettingsRestore?.root === root) return;
    if (state.nativeSettingsRestore) restoreNativeSettingsPage();
    const fragment = document.createDocumentFragment();
    while (root.firstChild) fragment.appendChild(root.firstChild);
    state.nativeSettingsRestore = {
      root,
      className: root.className,
      fragment
    };
  }

  function restoreNativeSettingsOnNativeTabClick(event) {
    if (!state.nativeSettingsActive) return;
    const button = event.target?.closest?.('nav[aria-label="Settings"] button');
    if (!button || button.dataset.codexmodNativeSettingsNav === "true") return;
    restoreNativeSettingsPage();
  }

  function restoreNativeSettingsPage() {
    const restore = state.nativeSettingsRestore;
    state.nativeSettingsActive = false;
    state.nativeSettingsRestore = null;
    if (!restore?.root?.isConnected) return false;
    restore.root.className = restore.className;
    restore.root.replaceChildren(restore.fragment);
    markNativeSettingsNavInactive();
    return true;
  }

  function nativeSettingsHeader() {
    const wrap = document.createElement("div");
    wrap.className = "flex items-center justify-between gap-3 pb-panel";
    const inner = document.createElement("div");
    inner.className = "flex min-w-0 flex-1 flex-col gap-1.5 pb-panel";
    const title = document.createElement("div");
    title.className = "electron:heading-lg heading-base truncate";
    title.textContent = "CodexMod";
    const subtitle = document.createElement("div");
    subtitle.className = "text-base font-normal text-token-text-tertiary";
    subtitle.textContent = "Load and manage mods for Codex.";
    inner.append(title, subtitle);
    wrap.append(inner);
    return wrap;
  }

  function nativeSettingsBody() {
    const body = document.createElement("div");
    body.className = "codexmod-settings-native flex flex-col gap-[var(--padding-panel)]";
    body.innerHTML = `
      <div class="codexmod-builtin-settings" data-field="builtinSettings"></div>
      <div class="codexmod-extension-settings" data-field="extensionSettings"></div>`;
    return body;
  }

  function markNativeSettingsNavActive() {
    document.querySelectorAll('nav[aria-label="Settings"] button').forEach((button) => {
      const active = button.dataset.codexmodNativeSettingsNav === "true";
      button.setAttribute("aria-selected", active ? "true" : "false");
      button.classList.toggle("bg-token-list-hover-background", active);
      const inner = button.querySelector(".flex.min-w-0.items-center");
      const icon = button.querySelector("svg");
      inner?.classList.toggle("text-token-list-active-selection-foreground", active);
      inner?.classList.toggle("text-token-foreground", !active);
      icon?.classList.toggle("text-token-list-active-selection-icon-foreground", active);
    });
  }

  function markNativeSettingsNavInactive() {
    document.querySelectorAll('nav[aria-label="Settings"] button[data-codexmod-native-settings-nav="true"]').forEach((button) => {
      button.setAttribute("aria-selected", "false");
      button.classList.remove("bg-token-list-hover-background");
      const inner = button.querySelector(".flex.min-w-0.items-center");
      const icon = button.querySelector("svg");
      inner?.classList.remove("text-token-list-active-selection-foreground");
      inner?.classList.add("text-token-foreground");
      icon?.classList.remove("text-token-list-active-selection-icon-foreground");
    });
  }

  function openNativeSettings() {
    if (renderNativeSettingsPage()) return;
    const sidebarSettings = [...document.querySelectorAll("button")]
      .find((button) => (button.innerText || button.textContent || "").trim() === "Settings");
    activateElement(sidebarSettings);
    activateSettingsMenuItem(8);
  }

  function retryNativeSettingsRender(attemptsLeft) {
    setTimeout(() => {
      if (renderNativeSettingsPage()) return;
      if (attemptsLeft > 1) {
        retryNativeSettingsRender(attemptsLeft - 1);
        return;
      }
      ensureSettings().overlay.classList.add("is-open");
      refreshSettings();
    }, 250);
  }

  function activateSettingsMenuItem(attemptsLeft) {
    setTimeout(() => {
      const menuSettings = [...document.querySelectorAll('[role="menuitem"], button, div')]
        .find((item) => (item.innerText || item.textContent || "").trim() === "Settings" && item.closest('[role="menu"]'));
      if (!menuSettings && attemptsLeft > 1) {
        activateSettingsMenuItem(attemptsLeft - 1);
        return;
      }
      activateElement(menuSettings);
      retryNativeSettingsRender(8);
    }, 150);
  }

  function activateElement(element) {
    if (!element) return;
    const options = {
      bubbles: true,
      cancelable: true,
      view: window,
      button: 0,
      buttons: 1,
      pointerId: 1,
      pointerType: "mouse",
      isPrimary: true
    };
    for (const type of ["pointerover", "pointerenter", "mouseover", "mouseenter", "pointermove", "mousemove", "pointerdown", "mousedown", "pointerup", "mouseup", "click"]) {
      const EventType = type.startsWith("pointer") && window.PointerEvent ? PointerEvent : MouseEvent;
      element.dispatchEvent(new EventType(type, options));
    }
  }

  async function openDevTools() {
    const result = await requestControl("/devtools");
    if (!result.devtoolsUrl) {
      notify("No DevTools target found", { tone: "warn", force: true });
      return;
    }
    window.open(result.devtoolsUrl, "_blank");
    notify("Opened DevTools");
  }

  function observe(selector, callback, options = {}) {
    const seen = new WeakSet();
    const root = options.root || document.documentElement;
    const visit = () => {
      document.querySelectorAll(selector).forEach((node) => {
        if (seen.has(node)) return;
        seen.add(node);
        safe(() => callback(node), `observe(${selector})`);
      });
    };
    visit();
    const observer = new MutationObserver(visit);
    observer.observe(root, { childList: true, subtree: true });
    return () => observer.disconnect();
  }

  function ensurePalette() {
    if (state.palette) return state.palette;

    const overlay = document.createElement("div");
    overlay.className = "codexmod-palette-overlay";
    overlay.innerHTML = `
      <div class="codexmod-palette" role="dialog" aria-modal="true" aria-label="CodexMod command palette">
        <div class="codexmod-palette-input-row">
          <span class="codexmod-palette-mark">⌘K</span>
          <input class="codexmod-palette-input" placeholder="Search Codex commands..." autocomplete="off" />
        </div>
        <div class="codexmod-palette-list" role="listbox"></div>
      </div>`;
    document.body.appendChild(overlay);

    const input = overlay.querySelector(".codexmod-palette-input");
    const list = overlay.querySelector(".codexmod-palette-list");
    const palette = { overlay, input, list, selected: 0, filtered: [] };

    input.addEventListener("input", () => {
      palette.selected = 0;
      refreshPalette();
    });

    input.addEventListener("keydown", (event) => {
      if (event.key === "Escape") {
        event.preventDefault();
        closePalette();
      } else if (event.key === "ArrowDown") {
        event.preventDefault();
        palette.selected = Math.min(palette.selected + 1, palette.filtered.length - 1);
        renderPalette();
      } else if (event.key === "ArrowUp") {
        event.preventDefault();
        palette.selected = Math.max(palette.selected - 1, 0);
        renderPalette();
      } else if (event.key === "Enter") {
        event.preventDefault();
        runSelectedCommand();
      }
    });

    overlay.addEventListener("click", (event) => {
      if (event.target === overlay) closePalette();
    });

    state.palette = palette;
    refreshPalette();
    return palette;
  }

  function scoreCommand(command, query) {
    const haystack = `${command.title} ${command.subtitle || ""} ${command.keywords || ""}`.toLowerCase();
    if (!query) return 1;
    return query.toLowerCase().split(/\s+/).every((part) => haystack.includes(part)) ? 1 : 0;
  }

  function refreshPalette() {
    if (!state.palette) return;
    const query = state.palette.input.value.trim();
    state.palette.filtered = [...state.commands.values()]
      .filter((command) => scoreCommand(command, query))
      .sort((a, b) => (a.title || "").localeCompare(b.title || ""));
    renderPalette();
  }

  function renderPalette() {
    const palette = ensurePalette();
    palette.list.replaceChildren();

    if (!palette.filtered.length) {
      const empty = document.createElement("div");
      empty.className = "codexmod-palette-empty";
      empty.textContent = "No commands found";
      palette.list.appendChild(empty);
      return;
    }

    palette.filtered.forEach((command, index) => {
      const item = document.createElement("button");
      item.type = "button";
      item.className = `codexmod-palette-item${index === palette.selected ? " is-selected" : ""}`;
      item.setAttribute("role", "option");
      item.innerHTML = `
        <span class="codexmod-palette-item-main">
          <span class="codexmod-palette-item-title"></span>
          <span class="codexmod-palette-item-subtitle"></span>
        </span>
        <span class="codexmod-palette-item-mod"></span>`;
      item.querySelector(".codexmod-palette-item-title").textContent = command.title;
      item.querySelector(".codexmod-palette-item-subtitle").textContent = command.subtitle || "";
      item.querySelector(".codexmod-palette-item-mod").textContent = command.modName;
      item.addEventListener("mouseenter", () => {
        palette.selected = index;
        renderPalette();
      });
      item.addEventListener("click", () => {
        palette.selected = index;
        runSelectedCommand();
      });
      palette.list.appendChild(item);
    });
  }

  function openPalette() {
    const palette = ensurePalette();
    palette.overlay.classList.add("is-open");
    palette.input.value = "";
    palette.selected = 0;
    refreshPalette();
    setTimeout(() => palette.input.focus(), 0);
  }

  function closePalette() {
    if (!state.palette) return;
    state.palette.overlay.classList.remove("is-open");
  }

  function runSelectedCommand() {
    const palette = ensurePalette();
    const command = palette.filtered[palette.selected];
    if (!command) return;
    closePalette();
    safe(() => command.run({ api: createApi(command.modName), command }), `command ${command.id}`);
  }

  function bindGlobalShortcut() {
    const handler = (event) => {
      const isK = event.key?.toLowerCase() === "k";
      if (isK && (event.metaKey || event.ctrlKey) && !event.shiftKey && !event.altKey) {
        event.preventDefault();
        event.stopPropagation();
        openPalette();
      } else if (event.key === "," && (event.metaKey || event.ctrlKey) && event.shiftKey) {
        event.preventDefault();
        event.stopPropagation();
        openSettings();
      }
    };
    window.addEventListener("keydown", handler, true);
    state.disposers.push(() => window.removeEventListener("keydown", handler, true));
  }

  function registerCoreCommands() {
    const api = createApi("core");
    state.disposers.push(api.registerCommand({
      id: "open-settings",
      title: "Open CodexMod Settings",
      subtitle: "Manage mods, reload, and developer tools",
      keywords: "settings preferences mods manager configure",
      run: openSettings
    }));
    state.disposers.push(api.registerCommand({
      id: "reload",
      title: "Reload CodexMod",
      subtitle: "Reinject runtime and reload enabled mods",
      keywords: "reload refresh reinject mods",
      run: reloadCodexMod
    }));
    state.disposers.push(api.registerCommand({
      id: "open-devtools",
      title: "Open Codex Renderer DevTools",
      subtitle: "Inspect the injected UI through Chrome DevTools",
      keywords: "devtools inspect debug cdp",
      run: openDevTools
    }));
  }

  function installOutputBridge() {
    const dispose = observe("[data-codexmod-output], [data-message-author-role], article, pre", (node) => {
      for (const hook of state.outputHooks) {
        safe(() => hook(node), "output hook");
      }
    });
    state.disposers.push(dispose);
  }

  function uninstallPrevious() {
    if (window.CodexMod?.dispose) window.CodexMod.dispose();
  }

  async function loadMod(mod) {
    const api = createApi(mod.name.replace(/\.js$/, ""));
    const setup = mod.setup;
    if (typeof setup !== "function") throw new Error("Mod must export default function setup(api)");
    const cleanup = await setup(api);
    state.mods.set(mod.name, { name: mod.name, url: mod.url, cleanup });
    if (typeof cleanup === "function") state.disposers.push(cleanup);
    log("info", `Loaded ${mod.name}`);
  }

  async function install(payload) {
    uninstallPrevious();
    await domReady();
    state.payload = payload;
    state.controlBaseUrl = payload.control?.port ? `http://127.0.0.1:${payload.control.port}` : "";
    injectStyle("codexmod-base-css", payload.baseCss || "");
    bindGlobalShortcut();
    installOutputBridge();
    installNativeSettingsIntegration();
    registerCoreCommands();

    window.CodexMod = {
      version: state.version,
      api: createApi("console"),
      openPalette,
      closePalette,
      openSettings,
      reload: reloadCodexMod,
      openDevTools,
      dispose() {
        restoreNativeSettingsPage();
        while (state.disposers.length) safe(() => state.disposers.pop()(), "dispose");
        document.querySelectorAll('[id^="codexmod-"], .codexmod-palette-overlay, .codexmod-settings-overlay, .codexmod-toast').forEach((node) => node.remove());
        state.mods.clear();
        state.commands.clear();
        state.componentTypes.clear();
        state.outputHooks.clear();
        state.settingsPages.clear();
        state.settingsSections.clear();
        state.palette = null;
        state.settings = null;
      }
    };

    for (const mod of payload.mods || []) {
      await loadMod(mod).catch((error) => {
        log("warn", `Could not load ${mod.name}:`, error);
        notify(`CodexMod could not load ${mod.name}`, { tone: "warn" });
      });
    }

    log("info", `Loaded ${state.mods.size} mod(s)`);
  }

  window.CodexModRuntime = { version: state.version, install };
})();
