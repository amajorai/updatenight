import { getToken, setToken } from "@/lib/storage";

const CLIENT_ID = "updatenight-extension";
const API_BASE = "https://server.updatenight.com";
const WEB_BASE = "https://updatenight.com";

async function pollToken(deviceCode: string, intervalSec: number) {
  while (true) {
    await new Promise((r) => setTimeout(r, intervalSec * 1000));
    try {
      const res = await fetch(`${API_BASE}/api/auth/device/token`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          grant_type: "urn:ietf:params:oauth:grant-type:device_code",
          device_code: deviceCode,
          client_id: CLIENT_ID,
        }),
      });
      const data = await res.json();
      if (data.access_token) {
        await setToken(data.access_token);
        browser.runtime.sendMessage({ type: "AUTH_COMPLETE", token: data.access_token }).catch(() => {});
        return;
      }
      if (data.error === "slow_down") {
        intervalSec = Math.min(intervalSec + 5, 30);
      } else if (data.error !== "authorization_pending") {
        return; // expired or denied
      }
    } catch {
      // network error, retry
    }
  }
}

async function lookupUrl(url: string) {
  try {
    const token = await getToken();
    const headers: Record<string, string> = { "Content-Type": "application/json" };
    if (token) headers["Authorization"] = `Bearer ${token}`;
    const res = await fetch(`${API_BASE}/api/entries/lookup`, {
      method: "POST",
      headers,
      body: JSON.stringify({ urls: [url] }),
    });
    const data = await res.json();
    return (data.items ?? [])[0] ?? null;
  } catch {
    return null;
  }
}

async function batchLookup(urls: string[]) {
  try {
    const token = await getToken();
    const headers: Record<string, string> = { "Content-Type": "application/json" };
    if (token) headers["Authorization"] = `Bearer ${token}`;
    const res = await fetch(`${API_BASE}/api/entries/lookup`, {
      method: "POST",
      headers,
      body: JSON.stringify({ urls }),
    });
    const data = await res.json();
    return data.items ?? [];
  } catch {
    return [];
  }
}

export default defineBackground(() => {
  // Context menus
  browser.runtime.onInstalled.addListener(() => {
    browser.contextMenus.create({
      id: "un-search",
      title: 'Search Update Night for "%s"',
      contexts: ["selection"],
    });
    browser.contextMenus.create({
      id: "un-ingest",
      title: "Submit this page to Update Night",
      contexts: ["page"],
    });
  });

  browser.contextMenus.onClicked.addListener((info, tab) => {
    if (info.menuItemId === "un-search" && info.selectionText) {
      const q = encodeURIComponent(info.selectionText.trim());
      browser.tabs.create({ url: `${WEB_BASE}/search?q=${q}` });
    }
    if (info.menuItemId === "un-ingest" && tab?.url) {
      getToken().then((token) => {
        if (!token) {
          browser.tabs.create({ url: `${WEB_BASE}/login` });
          return;
        }
        fetch(`${API_BASE}/api/ingest/url`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({ url: tab.url }),
        })
          .then(async (res) => {
            const data = await res.json();
            if (data.ok !== false) {
              console.info("[Update Night] Page submitted:", tab.url, data);
            }
          })
          .catch(() => {});
      });
    }
  });

  // Omnibox
  browser.omnibox.onInputEntered.addListener((text) => {
    const q = encodeURIComponent(text.trim());
    browser.tabs.query({ active: true, currentWindow: true }).then(([tab]) => {
      if (tab?.id) {
        browser.tabs.update(tab.id, { url: `${WEB_BASE}/search?q=${q}` });
      }
    });
  });

  browser.omnibox.onInputChanged.addListener((text, suggest) => {
    if (text.length > 2) {
      suggest([{ content: text, description: `Search Update Night for "${text}"` }]);
    }
  });

  // Message handler
  browser.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
    if (msg.type === "START_POLL") {
      pollToken(msg.deviceCode, msg.interval ?? 5);
      sendResponse({ ok: true });
      return false;
    }

    if (msg.type === "LOOKUP_URL") {
      lookupUrl(msg.url).then((entry) => sendResponse({ entry }));
      return true; // async
    }

    if (msg.type === "BATCH_LOOKUP") {
      batchLookup(msg.urls).then((items) => sendResponse({ items }));
      return true; // async
    }

    return false;
  });
});
