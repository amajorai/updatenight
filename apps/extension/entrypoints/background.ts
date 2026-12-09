import { getToken, setToken } from "@/lib/storage";
import { API_BASE, pollForToken } from "@/lib/auth";
import { runDeviceAuthorizationPoll } from "@/lib/device-poll";
import { isSavableUrl } from "@/lib/page-meta";
import {
  buildSaveInput,
  draftFromMeta,
  findDirectoryEntry,
  readTabMeta,
  type TabLike,
} from "@/lib/save-flow";
import {
  type ContextTarget,
  READ_CONTEXT_TARGET,
  type SaveKind,
  type SaveToastMessage,
  type ToastActionMessage,
} from "@/lib/save-messages";
import {
  deleteLibraryItem,
  describeLibraryError,
  getLastFolder,
  LibraryApiError,
  LIBRARY_URL,
  type SaveItemInput,
  type SaveSource,
  saveLibraryItem,
} from "@/lib/self-library";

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

// ---------------------------------------------------------------------------
// Saving to the private library from the right-click menu and the shortcut.
// ---------------------------------------------------------------------------

const SAVE_MENUS: { id: string; kind: SaveKind; title: string; contexts: string[] }[] = [
  { id: "un-save-page", kind: "page", title: "Save page to Update Night", contexts: ["page", "frame"] },
  { id: "un-save-link", kind: "link", title: "Save link to Update Night", contexts: ["link"] },
  { id: "un-save-image", kind: "image", title: "Save image to Update Night", contexts: ["image"] },
  { id: "un-save-selection", kind: "selection", title: "Save selection to Update Night", contexts: ["selection"] },
];

const SOURCE_BY_KIND: Record<SaveKind, SaveSource> = {
  page: "context-page",
  link: "context-link",
  image: "context-image",
  selection: "context-selection",
};

/** What a right-click carried, in the shape of browser.contextMenus.OnClickData. */
interface SaveClickInfo {
  pageUrl?: string;
  linkUrl?: string;
  srcUrl?: string;
  selectionText?: string;
}

interface PendingSave {
  tabId: number | null;
  kind: SaveKind;
  input: SaveItemInput;
  toast: Omit<SaveToastMessage, "phase">;
}

/** Saves that can still be retried or undone, by request id. Kept small. */
const pendingSaves = new Map<string, PendingSave>();
let badgeTimer: ReturnType<typeof setTimeout> | null = null;

function rememberPending(requestId: string, pending: PendingSave) {
  pendingSaves.set(requestId, pending);
  while (pendingSaves.size > 20) {
    const oldest = pendingSaves.keys().next().value;
    if (oldest === undefined) break;
    pendingSaves.delete(oldest);
  }
}

function newRequestId(): string {
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

function relativeTime(iso: string | undefined): string {
  if (!iso) return "";
  const then = Date.parse(iso);
  if (!Number.isFinite(then)) return "";
  const minutes = Math.round((Date.now() - then) / 60000);
  if (minutes < 1) return "Saved just now";
  if (minutes < 60) return `Saved ${minutes} min ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `Saved ${hours} h ago`;
  const days = Math.round(hours / 24);
  if (days < 30) return `Saved ${days} ${days === 1 ? "day" : "days"} ago`;
  return `Saved ${new Date(then).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" })}`;
}

const BADGE: Record<SaveToastMessage["phase"], { text: string; colour: string; title: string }> = {
  saving: { text: "…", colour: "#171717", title: "Saving to your library" },
  saved: { text: "OK", colour: "#171717", title: "Saved to your library" },
  already: { text: "OK", colour: "#171717", title: "Already in your library" },
  removed: { text: "", colour: "#171717", title: "Removed from your library" },
  error: { text: "!", colour: "#dc2626", title: "Could not save" },
  "undo-failed": { text: "!", colour: "#dc2626", title: "Undo did not go through" },
  offline: { text: "Off", colour: "#525252", title: "You are offline. Nothing was saved." },
  "signed-out": { text: "!", colour: "#525252", title: "Sign in to save" },
};

/** When a page will not take the toast (blocked pages, no content script), the action badge says it. */
async function showBadge(tabId: number | null, toast: SaveToastMessage) {
  const badge = BADGE[toast.phase];
  const target = tabId === null ? {} : { tabId };
  try {
    await browser.action.setBadgeBackgroundColor({ ...target, color: badge.colour });
    await browser.action.setBadgeText({ ...target, text: badge.text });
    const detail = toast.detail ? ` ${toast.detail}` : toast.title ? `: ${toast.title}` : "";
    await browser.action.setTitle({ ...target, title: `Update Night. ${badge.title}${detail}` });
  } catch {}
  if (badgeTimer) clearTimeout(badgeTimer);
  badgeTimer = null;
  if (toast.phase !== "saving") {
    badgeTimer = setTimeout(() => {
      void browser.action.setBadgeText({ ...target, text: "" }).catch(() => undefined);
      void browser.action.setTitle({ ...target, title: "Update Night" }).catch(() => undefined);
    }, 4500);
  }
}

/** Draws the toast in the page, or falls back to the badge. Returns how it was shown. */
async function notify(tabId: number | null, toast: SaveToastMessage): Promise<"toast" | "badge"> {
  if (tabId !== null) {
    try {
      const res = (await browser.tabs.sendMessage(tabId, toast)) as { shown?: boolean } | undefined;
      if (res?.shown) {
        // A toast replaces any badge left by an earlier blocked save.
        void browser.action.setBadgeText({ tabId, text: "" }).catch(() => undefined);
        return "toast";
      }
    } catch {}
  }
  await showBadge(tabId, toast);
  return "badge";
}

async function readContextTarget(tabId: number): Promise<ContextTarget | null> {
  try {
    return ((await browser.tabs.sendMessage(tabId, { type: READ_CONTEXT_TARGET })) as ContextTarget) ?? null;
  } catch {
    return null;
  }
}

function fileNameOf(url: string): string {
  try {
    const last = new URL(url).pathname.split("/").filter(Boolean).pop() ?? "";
    return decodeURIComponent(last).slice(0, 120);
  } catch {
    return "";
  }
}

async function buildContextInput(
  kind: SaveKind,
  tab: TabLike,
  info: SaveClickInfo,
  source: SaveSource
): Promise<{ input: SaveItemInput; toast: Omit<SaveToastMessage, "phase" | "requestId"> }> {
  const meta = await readTabMeta(tab);
  const folderId = await getLastFolder().catch(() => null);

  if (kind === "link" && info.linkUrl) {
    const target = typeof tab.id === "number" ? await readContextTarget(tab.id) : null;
    const linkMeta = {
      ...meta,
      url: info.linkUrl.split("#")[0],
      canonicalUrl: null,
      title: target?.linkText?.trim() || info.linkUrl,
      description: "",
      cover: null,
      favicon: (() => {
        try {
          return `${new URL(info.linkUrl).origin}/favicon.ico`;
        } catch {
          return null;
        }
      })(),
      siteName: null,
      ogType: null,
      publishedTime: null,
      keywords: [],
      articleLike: false,
      selection: "",
    };
    const entry = await findDirectoryEntry(linkMeta);
    const draft = { ...draftFromMeta(linkMeta, entry), folderId };
    const input = buildSaveInput(linkMeta, draft, source, { entryId: entry?._id ?? null, url: linkMeta.url });
    input.note = `Found on ${meta.url}`;
    return {
      input,
      toast: { type: "UN_SAVE_TOAST", kind, title: input.title, thumb: null, favicon: linkMeta.favicon },
    };
  }

  const entry = await findDirectoryEntry(meta);
  const draft = { ...draftFromMeta(meta, entry), folderId };

  if (kind === "image" && info.srcUrl) {
    const target = typeof tab.id === "number" ? await readContextTarget(tab.id) : null;
    const imageUrl = info.srcUrl.startsWith("data:") ? null : info.srcUrl;
    const alt = target?.imageAlt?.trim() ?? "";
    const input = buildSaveInput(
      meta,
      { ...draft, cover: imageUrl ?? draft.cover, description: alt || draft.description },
      source,
      { entryId: entry?._id ?? null, imageUrl }
    );
    const title = alt || fileNameOf(info.srcUrl) || input.title;
    return {
      input,
      toast: { type: "UN_SAVE_TOAST", kind, title, thumb: imageUrl, favicon: meta.favicon },
    };
  }

  if (kind === "selection") {
    const selection = (info.selectionText ?? meta.selection ?? "").trim().slice(0, 5000);
    const input = buildSaveInput(meta, { ...draft, note: selection }, source, {
      entryId: entry?._id ?? null,
      selection,
    });
    return {
      input,
      toast: {
        type: "UN_SAVE_TOAST",
        kind,
        title: input.title,
        thumb: null,
        favicon: meta.favicon,
        quote: selection.length > 280 ? `${selection.slice(0, 277)}...` : selection,
      },
    };
  }

  const input = buildSaveInput(meta, draft, source, { entryId: entry?._id ?? null });
  return {
    input,
    toast: { type: "UN_SAVE_TOAST", kind: "page", title: input.title, thumb: input.cover, favicon: meta.favicon },
  };
}

/** Sends the save and reports each step in the page. Never reports a save the server did not make. */
async function runSave(requestId: string, pending: PendingSave) {
  const { tabId } = pending;
  const base = { ...pending.toast, requestId };
  await notify(tabId, { ...base, phase: "saving" });
  try {
    const { item, created } = await saveLibraryItem(pending.input);
    await notify(tabId, {
      ...base,
      phase: created ? "saved" : "already",
      itemId: item._id,
      folderName: item.folder?.name ?? null,
      detail: created ? undefined : relativeTime(item.createdAt),
    });
  } catch (error) {
    if (error instanceof LibraryApiError && error.reason === "unauthorized" && error.status === 401 && !(await getToken())) {
      await notify(tabId, { ...base, phase: "signed-out", detail: "Your library is private, so saving needs you signed in." });
      return;
    }
    const words = describeLibraryError(error);
    const offline = error instanceof LibraryApiError && error.reason === "offline";
    await notify(tabId, { ...base, phase: offline ? "offline" : "error", detail: words.detail });
  }
}

async function startSave(kind: SaveKind, tab: TabLike | undefined, info: SaveClickInfo, source: SaveSource) {
  const tabId = typeof tab?.id === "number" ? tab.id : null;
  const requestId = newRequestId();
  const pageUrl = info.pageUrl ?? tab?.url;
  const targetUrl = kind === "link" ? info.linkUrl : pageUrl;
  const fallbackTitle = tab?.title ?? targetUrl ?? "This page";

  if (!tab || !isSavableUrl(targetUrl)) {
    await notify(tabId, {
      type: "UN_SAVE_TOAST",
      requestId,
      kind,
      phase: "error",
      title: fallbackTitle,
      detail: "Browser pages and extension stores can't be saved. Nothing was saved.",
    });
    return;
  }

  if (!(await getToken())) {
    await notify(tabId, {
      type: "UN_SAVE_TOAST",
      requestId,
      kind,
      phase: "signed-out",
      title: fallbackTitle,
      detail: "Your library is private, so saving needs you signed in.",
    });
    return;
  }

  await notify(tabId, { type: "UN_SAVE_TOAST", requestId, kind, phase: "saving", title: fallbackTitle });

  const built = await buildContextInput(kind, tab, info, source);
  const pending: PendingSave = { tabId, kind, input: built.input, toast: { ...built.toast, requestId } };
  rememberPending(requestId, pending);
  await runSave(requestId, pending);
}

async function activeTab(): Promise<TabLike | undefined> {
  const [tab] = await browser.tabs.query({ active: true, lastFocusedWindow: true });
  return tab;
}

async function openLibrary() {
  await browser.tabs.create({ url: LIBRARY_URL });
}

async function openSignIn() {
  try {
    await browser.action.openPopup();
    return;
  } catch {}
  await browser.tabs.create({ url: browser.runtime.getURL("/popup.html") });
}

async function handleToastAction(msg: ToastActionMessage): Promise<unknown> {
  switch (msg.type) {
    case "UN_TOAST_UNDO": {
      try {
        await deleteLibraryItem(msg.itemId);
        return { ok: true };
      } catch (error) {
        const status = error instanceof LibraryApiError && error.status ? ` (${error.status})` : "";
        const offline = error instanceof LibraryApiError && error.reason === "offline";
        return {
          ok: false,
          detail: offline
            ? "You are offline. The save is still in your library."
            : `Undo could not reach your library${status}. The save is still there.`,
        };
      }
    }
    case "UN_TOAST_RETRY": {
      const pending = pendingSaves.get(msg.requestId);
      if (!pending) return { ok: false };
      void runSave(msg.requestId, pending);
      return { ok: true };
    }
    case "UN_TOAST_OPEN_LIBRARY":
      await openLibrary();
      return { ok: true };
    case "UN_TOAST_SIGN_IN":
      await openSignIn();
      return { ok: true };
  }
}

function createMenus() {
  browser.contextMenus.removeAll(() => {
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
    browser.contextMenus.create({ id: "un-save-sep", type: "separator", contexts: ["all"] });
    for (const menu of SAVE_MENUS) {
      browser.contextMenus.create({
        id: menu.id,
        title: menu.title,
        contexts: menu.contexts as [`${Browser.contextMenus.ContextType}`],
      });
    }
  });
}

export default defineBackground(() => {
  // Context menus
  browser.runtime.onInstalled.addListener(createMenus);

  browser.contextMenus.onClicked.addListener((info, tab) => {
    const saveMenu = SAVE_MENUS.find((menu) => menu.id === info.menuItemId);
    if (saveMenu) {
      void startSave(saveMenu.kind, tab, info, SOURCE_BY_KIND[saveMenu.kind]);
      return;
    }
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

  // Keyboard shortcut (manifest commands): save the current page.
  browser.commands.onCommand.addListener((command, tab) => {
    if (command !== "save-page") return;
    void (async () => {
      const target = tab?.id ? tab : await activeTab();
      await startSave("page", target, { pageUrl: target?.url }, "shortcut");
    })();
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
  browser.runtime.onMessage.addListener((msg, sender, sendResponse) => {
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

    if (
      msg.type === "UN_TOAST_UNDO" ||
      msg.type === "UN_TOAST_RETRY" ||
      msg.type === "UN_TOAST_OPEN_LIBRARY" ||
      msg.type === "UN_TOAST_SIGN_IN"
    ) {
      handleToastAction(msg as ToastActionMessage)
        .then((res) => sendResponse(res))
        .catch(() => sendResponse({ ok: false }));
      return true; // async
    }

    // The same save the right-click menu and the shortcut run, started from an
    // extension page. Only extension pages may send it (never a web page).
    if (msg.type === "SAVE_FROM_EXTENSION") {
      const fromExtension = typeof sender.url === "string" && sender.url.startsWith(browser.runtime.getURL("/"));
      const kind = msg.kind as SaveKind;
      if (!fromExtension || !SAVE_MENUS.some((m) => m.kind === kind) || typeof msg.tabId !== "number") {
        sendResponse({ ok: false });
        return false;
      }
      browser.tabs
        .get(msg.tabId)
        .then((tab) =>
          startSave(kind, tab, { pageUrl: tab.url, ...(msg.info ?? {}) }, msg.source === "shortcut" ? "shortcut" : SOURCE_BY_KIND[kind])
        )
        .then(() => sendResponse({ ok: true }))
        .catch(() => sendResponse({ ok: false }));
      return true; // async
    }

    return false;
  });
});
