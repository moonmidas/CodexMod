const SETTINGS_KEY = "codexmod.components.settings.v1";

const DEFAULT_SETTINGS = Object.freeze({
  renderer: true,
  mediaEmbeds: true,
  linkPreviews: true,
  tablePolish: false,
  autoPromptHelper: true,
  promptInjection: false,
  onboardingDismissed: false,
  videoPreviewMigration: 2,
});

function createSettings({
  button,
  currentVersion,
  defaultUpdateCheck,
  el,
  insertPrompt,
  rerenderAll,
  updatePromptText,
}) {
  function loadSettings() {
    try {
      const stored = JSON.parse(localStorage.getItem(SETTINGS_KEY) || "{}");
      const settings = { ...DEFAULT_SETTINGS, ...stored };
      settings.tablePolish = false;
      settings.promptInjection = false;
      delete settings.componentBlocks;
      delete settings.dashboards;
      delete settings.intake;
      delete settings.htmlWidgets;
      if (stored.videoPreviewMigration !== 2) {
        settings.mediaEmbeds = true;
        settings.linkPreviews = true;
        settings.promptInjection = false;
        settings.videoPreviewMigration = 2;
        localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
      }
      return settings;
    } catch {
      return { ...DEFAULT_SETTINGS };
    }
  }

  function saveSettings(state) {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(state.settings));
  }

  function setSetting(state, key, value) {
    if (key === "promptInjection") value = false;
    state.settings[key] = Boolean(value);
    saveSettings(state);
    rerenderAll(state);
    refreshSettings(state);
  }

  function registerSettings(state) {
    const page = {
      id: "main",
      title: "Codex Components",
      description: "Structured chat components, media cards, link previews, and polished tables.",
      iconSvg:
        '<svg width="20" height="20" viewBox="0 0 20 20" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">' +
        '<rect x="3" y="4" width="14" height="12" rx="2" stroke="currentColor" stroke-width="1.5"/>' +
        '<path d="M6 8h3M6 11h8M12 8h2" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/>' +
        "</svg>",
      sections: () => settingsSections(state),
    };

    if (typeof state.api.settings?.registerPage === "function") {
      state.pageHandle = state.api.settings.registerPage(page);
    }
  }

  function refreshSettings(state) {
    if (typeof state.api.settings?.refresh === "function") {
      state.api.settings.refresh();
      return;
    }
    if (state.pageRoot) renderSettingsPage(state.pageRoot, state);
  }

  function renderSettingsPage(root, state) {
    state.pageRoot = root;
    root.innerHTML = "";
    root.append(el("div", {}, settingsSections(state).map((section) => {
      return el("section", {}, [
        el("h3", {}, [section.title]),
        ...(section.description ? [el("p", {}, [section.description])] : []),
        el("div", {}, section.rows.map((row) => fallbackRow(row))),
      ]);
    })));
  }

  function settingsSections(state) {
    const update = state.updateCheck || defaultUpdateCheck();
    const status = updateStatusCopy(update);
    const updateDetails = [
      `Installed ${currentVersion}`,
      update.latestVersion ? `Latest ${update.latestVersion}` : "",
      update.checkedAt ? `Checked ${formatCheckedAt(update.checkedAt)}` : "",
    ].filter(Boolean).join(" · ");

    return [
      {
        id: "codex-components-rendering",
        title: "Codex Components",
        description: "Turn raw tool output into readable chat components, tables, media cards, and link previews.",
        rows: [
          toggleSettingRow(state, "renderer", "Enable renderer", "Render component blocks in chat."),
        ],
      },
      {
        id: "codex-components-automatic-polish",
        title: "Automatic Polish",
        rows: [
          toggleSettingRow(state, "tablePolish", "Polish normal tables", "Restyle Markdown/tool tables so they read closer to Claude Cowork."),
          toggleSettingRow(state, "mediaEmbeds", "Preview video links", "Turn YouTube links into native preview cards in chat."),
          toggleSettingRow(state, "linkPreviews", "Open Graph-style link cards", "Show clean link cards in chat without touching tabular data."),
          toggleSettingRow(state, "autoPromptHelper", "Prompt helper", "Keep a copyable instruction contract for model responses that should become components."),
        ],
      },
      {
        id: "codex-components-updates",
        title: "Updates",
        rows: [
          {
            id: "update-status",
            type: "value",
            title: status.label,
            description: `${status.body}${updateDetails ? ` ${updateDetails}.` : ""}`,
            value: update.latestVersion || currentVersion,
          },
          {
            id: "update-from-github",
            type: "action",
            title: "Update from GitHub",
            description: "Insert the safe update prompt for the current CodexMod installer flow.",
            label: "Insert",
            onClick: () => insertPrompt(updatePromptText(state.updateCheck?.latestVersion)),
          },
        ],
      },
      {
        id: "codex-components-quick-actions",
        title: "Quick Actions",
        rows: [
          {
            id: "example-prompt",
            type: "action",
            title: "Example prompt",
            description: "Insert a compact prompt for one mixed component group.",
            label: "Insert",
            onClick: () => insertPrompt(examplePromptText()),
          },
          {
            id: "component-gallery",
            type: "action",
            title: "Component gallery",
            description: "Insert a prompt that asks the agent to render every supported chat component.",
            label: "Insert",
            onClick: () => insertPrompt(componentGalleryPromptText()),
          },
          {
            id: "prompt-contract",
            type: "action",
            title: "Copy prompt contract",
            description: promptContractDescription(state.settings),
            label: "Copy",
            onClick: () => navigator.clipboard.writeText(promptContractText()),
          },
        ],
      },
    ];
  }

  function toggleSettingRow(state, key, title, description) {
    return {
      id: key,
      type: "toggle",
      title,
      description,
      checked: () => Boolean(state.settings[key]),
      onChange: (value) => setSetting(state, key, value),
    };
  }

  function fallbackRow(row) {
    if (row.type === "toggle") {
      const input = el("input", { type: "checkbox" });
      input.checked = Boolean(typeof row.checked === "function" ? row.checked() : row.checked);
      input.addEventListener("change", () => row.onChange?.(input.checked));
      return el("label", {}, [el("span", {}, [row.title]), input]);
    }
    if (row.type === "action" || row.type === "button") {
      return el("div", {}, [
        el("span", {}, [row.title]),
        button(row.label || "Open", () => row.onClick?.()),
      ]);
    }
    return el("div", {}, [row.title, row.value ? ` ${row.value}` : ""]);
  }

  function updateStatusCopy(update) {
    if (update.status === "checking") return { label: "Checking", tone: "tone-blue", body: "Checking GitHub for the latest Codex Components manifest." };
    if (update.status === "available") return { label: "Update available", tone: "tone-amber", body: `Version ${update.latestVersion} is available on GitHub.` };
    if (update.status === "up_to_date") return { label: "Up to date", tone: "tone-teal", body: "You are running the latest published Codex Components version." };
    if (update.status === "manual") return { label: "Ready", tone: "tone-teal", body: "Update Codex Components from GitHub whenever you want the latest version." };
    return { label: "Ready", tone: "tone-teal", body: "Update Codex Components from GitHub whenever you want the latest version." };
  }

  function formatCheckedAt(timestamp) {
    try {
      return new Date(timestamp).toLocaleString();
    } catch {
      return "recently";
    }
  }

  function examplePromptText() {
    return "Create a Codex Components group with metrics, insights, progress, timeline, table, recommendations, actions, choices, and one compact html component.";
  }

  function componentGalleryPromptText() {
    return "Create a Codex Components gallery with one example of every supported v0.2 component type: group, metrics, insights, funnel, bars, progress, callouts, records, alerts, comparison, timeline, quote, tags, table, recommendations, actions, choices, and html.";
  }

  function promptContractDescription(settings) {
    return settings.autoPromptHelper
      ? "Copy the response contract for agents or skills that should output beautiful chat components."
      : "Prompt helper is off, but you can still copy the response contract manually.";
  }

  function promptContractText() {
    return [
      "When tool results contain analytics, funnel, campaign, revenue, retention, table, comparison data, or structured choices, prefer codex-component blocks over prose-only output.",
      "Use fenced JSON blocks with language codex-component.",
      "Supported component types: group, metrics, insights, funnel, bars, progress, callouts, records, alerts, comparison, timeline, quote, tags, table, recommendations, actions, choices, html.",
      "Use group only to combine several components; otherwise emit the exact component directly.",
      "Use choices for selectable follow-up prompts.",
      "Use html only for bounded custom visuals or advanced mini-tools that cannot be expressed with declarative components.",
      "Do not use html for long lists, repeated rows, tables, record grids, or nested card layouts; use table, timeline, records, insights, or group instead.",
      "If html is necessary, keep it bounded, transparent, and mostly non-scrolling; avoid custom overflow containers, position:fixed, and giant repeated row markup.",
      "Use concise labels, short interpretations, and color intent: blue neutral, teal good, amber warning, red problem.",
      "For video URLs, leave the URL as a normal link; Codex Components will preview it outside tables.",
      "For links with useful context, leave the URL as a normal link; Codex Components will show an Open Graph-style card outside tables.",
      "Do not put link preview cards inside tables.",
    ].join("\n");
  }

  return {
    DEFAULT_SETTINGS,
    SETTINGS_KEY,
    loadSettings,
    registerSettings,
    renderSettingsPage,
    saveSettings,
    settingsSections,
    setSetting,
  };
}

module.exports = { createSettings, DEFAULT_SETTINGS, SETTINGS_KEY };
