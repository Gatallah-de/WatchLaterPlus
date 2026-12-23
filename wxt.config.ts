import { defineConfig } from "wxt";

export default defineConfig({
  srcDir: "src",
  publicDir: "public",
  // Explicit imports everywhere: easier to read and to lint than WXT's auto-imports.
  imports: false,
  // The side panel is written in Preact with the automatic JSX runtime.
  vite: () => ({ oxc: { jsx: { runtime: "automatic", importSource: "preact" } } }),
  manifest: ({ mode }) => ({
    name: "__MSG_ext_name__",
    short_name: "WL+",
    description: "__MSG_ext_desc__",
    default_locale: "en",
    // activeTab + scripting: the overlay is injected only into the tab the person just used
    // the context menu or the shortcut in. No host permissions, so no warning on install.
    // favicon: icons next to sources come from the browser's cache, never from the sites.
    // WXT adds sidePanel for the side panel entry point.
    permissions: ["storage", "contextMenus", "activeTab", "scripting", "favicon"],
    // The e2e build may script the test pages without a click (see e2e/fixtures.ts).
    ...(mode === "e2e" && { host_permissions: ["http://example.test/*"] }),
    action: { default_title: "WatchLater+" },
    commands: {
      "save-selection": {
        suggested_key: { default: "Alt+Shift+S" },
        description: "Save the selected text to a list",
      },
    },
    // chrome.sidePanel.setPanelBehavior arrived in Chrome 116.
    minimum_chrome_version: "116",
  }),
});
