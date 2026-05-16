import { defineConfig } from "wxt";

export default defineConfig({
  modules: ["@wxt-dev/module-react"],
  runner: {
    chromiumArgs: ["--no-sandbox"],
  },
  manifest: {
    name: "Update Night",
    description: "Discover AI tools, skills, and MCPs — right from your browser",
    permissions: ["storage", "contextMenus", "activeTab", "tabs"],
    host_permissions: [
      "https://server.updatenight.com/*",
      "https://updatenight.com/*",
    ],
    omnibox: { keyword: "un" },
    chrome_url_overrides: { newtab: "newtab.html" },
    action: {
      default_popup: "popup.html",
      default_title: "Update Night",
    },
  },
});
