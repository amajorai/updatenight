import { getToken, setToken } from "@/lib/storage";
import { API_BASE, pollForToken } from "@/lib/auth";
import { runDeviceAuthorizationPoll } from "@/lib/device-poll";

const WEB_BASE = "https://updatenight.com";
const activePolls = new Map<string, AbortController>();

function waitWithAbort(milliseconds: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve) => {
    if (signal.aborted) {
      resolve();
      return;
    }

    const finish = () => {
      clearTimeout(timeout);
      signal.removeEventListener("abort", finish);
      resolve();
    };
    const timeout = setTimeout(finish, milliseconds);
    signal.addEventListener("abort", finish, { once: true });
  });
}

async function pollToken(deviceCode: string, interval: number, expiresIn: number) {
  activePolls.get(deviceCode)?.abort();
  const controller = new AbortController();
  activePolls.set(deviceCode, controller);

  try {
    await runDeviceAuthorizationPoll({
      expiresInSeconds: expiresIn,
      intervalSeconds: interval,
      signal: controller.signal,
      wait: waitWithAbort,
      poll: (signal) => pollForToken(deviceCode, signal),
      onAuthorized: async (token) => {
        await setToken(token);
        await browser.runtime
          .sendMessage({ type: "AUTH_COMPLETE", token })
          .catch(() => undefined);
      },
      onFailure: async (reason) => {
        const message =
          reason === "denied"
            ? "Sign-in was denied. Start again to retry."
            : reason === "expired"
              ? "The sign-in code expired. Start again to retry."
              : "Sign-in could not finish. Check your connection and try again.";
        await browser.runtime
          .sendMessage({ type: "AUTH_FAILED", message })
          .catch(() => undefined);
      },
    });
  } finally {
    if (activePolls.get(deviceCode) === controller) {
      activePolls.delete(deviceCode);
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
      if (
        typeof msg.deviceCode !== "string" ||
        typeof msg.expiresIn !== "number" ||
        !Number.isFinite(msg.expiresIn) ||
        msg.expiresIn <= 0
      ) {
        sendResponse({ ok: false });
        return false;
      }
      void pollToken(msg.deviceCode, Number(msg.interval) || 5, msg.expiresIn).catch(
        () => {
          browser.runtime
            .sendMessage({
              type: "AUTH_FAILED",
              message: "Sign-in could not finish. Check your connection and try again.",
            })
            .catch(() => undefined);
        }
      );
      sendResponse({ ok: true });
      return false;
    }

    if (msg.type === "STOP_POLL") {
      if (typeof msg.deviceCode === "string") {
        activePolls.get(msg.deviceCode)?.abort();
      }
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
