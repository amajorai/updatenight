import { defineConfig } from "wxt";

export default defineConfig({
  modules: ["@wxt-dev/module-react"],
  runner: {
    chromiumArgs: ["--no-sandbox"],
  },
  manifest: {
    name: "Update Night",
    description: "Save what you find to your private Update Night library, and discover AI tools, skills and MCPs.",
    permissions: ["storage", "contextMenus", "activeTab", "tabs", "scripting"],
    host_permissions: [
      "https://api.updatenight.com/*",
      "https://app.updatenight.com/*",
    ],
    omnibox: { keyword: "un" },
    chrome_url_overrides: { newtab: "newtab.html" },
    action: {
      default_popup: "popup.html",
      default_title: "Update Night",
    },
    commands: {
      "save-page": {
        suggested_key: { default: "Alt+Shift+S" },
        description: "Save this page to Update Night",
      },
    },
    web_accessible_resources: [
      {
        resources: ["fonts/*"],
        matches: ["<all_urls>"],
      },
    ],
  },
});
