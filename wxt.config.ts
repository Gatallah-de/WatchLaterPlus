import { defineConfig } from "wxt";

export default defineConfig({
  srcDir: "src",
  publicDir: "public",
  // Explicit imports everywhere: easier to read and to lint than WXT's auto-imports.
  imports: false,
  manifest: {
    name: "__MSG_ext_name__",
    short_name: "WL+",
    description: "__MSG_ext_desc__",
    default_locale: "en",
    permissions: ["storage", "contextMenus"],
    action: { default_title: "WatchLater+" },
    minimum_chrome_version: "100",
  },
});
