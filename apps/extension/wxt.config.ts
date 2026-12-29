import { defineConfig } from "wxt";
import { hostPermission, resolveHosts } from "./lib/hosts";

// The extension talks to one API host. It is the only host permission: the
// content script reads pages for the "On Update Night" card and for saving,
// and all network calls go through the background to the API.
const hosts = resolveHosts({
  WXT_WEB_URL: process.env.WXT_WEB_URL,
  WXT_API_URL: process.env.WXT_API_URL,
});

export default defineConfig({
  modules: ["@wxt-dev/module-react"],
  manifestVersion: 3,
  webExt: {
    chromiumArgs: ["--no-sandbox"],
  },
  manifest: {
    name: "Update Night",
    description:
      "Save pages to your private Update Night library, see when a site is listed, and get news, tools and your saves on new tabs.",
    homepage_url: hosts.webUrl,
    permissions: ["storage", "contextMenus", "activeTab", "scripting"],
    host_permissions: [hostPermission(hosts.apiUrl)],
    omnibox: { keyword: "un" },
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
  hooks: {
    "build:manifestGenerated": (wxt, manifest) => {
      if (wxt.config.browser !== "firefox") return;
      // AMO needs a fixed id and the data the add-on sends, stated up front.
      // The extension sends the address of the page you are on (browsing
      // activity), when you save, its title and text (website content), and
      // what you search for in the popup, on the new tab page or after "un" in
      // the address bar.
      (manifest as Record<string, unknown>).browser_specific_settings = {
        gecko: {
          id: "extension@updatenight.com",
          strict_min_version: "140.0",
          data_collection_permissions: {
            required: ["browsingActivity", "websiteContent", "searchTerms"],
            optional: [],
          },
        },
      };
    },
  },
});
