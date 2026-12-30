import { getToken } from "@/lib/storage";
import { WEB_BASE } from "@/lib/config";
import { RESUME_POLL } from "@/lib/pending-sign-in";
import { cancelPoll, pollToken, resumePoll } from "@/lib/sign-in-poll";
import { escapeCatalogText } from "@/lib/catalog";
import { imageWords, linkWords } from "@/lib/context-target";
import { batchLookup, handlePageLookup, listedTabs } from "@/lib/page-lookup";
import { notify, relativeTime } from "@/lib/save-notify";
import { isSavableUrl } from "@/lib/page-meta";
import { dropPendingSave, getPendingSave, keepPendingSave, type PendingSave } from "@/lib/pending-saves";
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
import { PAGE_CARD_LOOKUP, PAGE_CARD_SAVE } from "@/lib/page-card";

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

function newRequestId(): string {
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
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
      title: linkWords(target, info.linkUrl) || info.linkUrl,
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
    const alt = imageWords(target, info.srcUrl);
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
    const { item, created, added } = await saveLibraryItem(pending.input);
    void dropPendingSave(requestId);
    await notify(tabId, {
      ...base,
      phase: created ? "saved" : "already",
      itemId: item._id,
      added,
      folderName: item.folder?.name ?? null,
      detail: created ? undefined : relativeTime(item.createdAt),
    });
  } catch (error) {
    if (error instanceof LibraryApiError && error.reason === "unauthorized") {
      await notify(tabId, { ...base, phase: "signed-out", detail: "Your saves are private, so saving needs you signed in." });
      return;
    }
    const words = describeLibraryError(error);
    const offline = error instanceof LibraryApiError && error.reason === "offline";
    // The page is saved, and the same words will not fit the next time either.
    const canRetry = !(error instanceof LibraryApiError && error.reason === "no-room");
    if (!canRetry) void dropPendingSave(requestId);
    await notify(tabId, { ...base, phase: offline ? "offline" : "error", detail: words.detail, canRetry });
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
      canRetry: false,
      detail:
        kind === "link"
          ? "Only links to web pages can be saved. Nothing was saved."
          : "Browser pages and extension stores can't be saved. Nothing was saved.",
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
      detail: "Your saves are private, so saving needs you signed in.",
    });
    return;
  }

  await notify(tabId, { type: "UN_SAVE_TOAST", requestId, kind, phase: "saving", title: fallbackTitle });

  const built = await buildContextInput(kind, tab, info, source);
  const pending: PendingSave = { tabId, kind, input: built.input, toast: { ...built.toast, requestId } };
  await keepPendingSave(requestId, pending);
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

async function handleToastAction(msg: ToastActionMessage, tab: TabLike | undefined): Promise<unknown> {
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
            ? "You are offline. It is still in Saved."
            : `Undo could not reach Update Night${status}. It is still in Saved.`,
        };
      }
    }
    case "UN_TOAST_RETRY": {
      const pending = await getPendingSave(msg.requestId);
      if (!pending) {
        await notify(tab?.id ?? null, {
          type: "UN_SAVE_TOAST",
          requestId: msg.requestId,
          kind: "page",
          phase: "error",
          title: tab?.title ?? "This page",
          canRetry: false,
          detail: "This save can't be tried again. Start it again from the page.",
        });
        return { ok: false };
      }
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
  // A sign-in that waited when the browser stopped this background goes on.
  void resumePoll();
  // Firefox stops a background without events. A waiting sign-in writes to the
  // storage at each check, and this makes each write an event.
  browser.storage.onChanged.addListener(() => undefined);

  // Context menus
  browser.runtime.onInstalled.addListener(createMenus);
  browser.tabs.onRemoved.addListener((tabId) => listedTabs.delete(tabId));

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
    const q = text.trim();
    const url = q ? `${WEB_BASE}/search?q=${encodeURIComponent(q)}` : `${WEB_BASE}/search`;
    browser.tabs.query({ active: true, currentWindow: true }).then(([tab]) => {
      if (tab?.id) {
        browser.tabs.update(tab.id, { url });
      }
    });
  });

  browser.omnibox.onInputChanged.addListener((text, suggest) => {
    if (text.length > 2) {
      // Chrome reads the description as XML, and refuses a bare & or <. Firefox shows it as it is.
      const words = import.meta.env.FIREFOX ? text : escapeCatalogText(text);
      suggest([{ content: text, description: `Search Update Night for "${words}"` }]);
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
              deviceCode: msg.deviceCode,
              message: "Sign-in could not finish. Check your connection and try again.",
            })
            .catch(() => undefined);
        }
      );
      sendResponse({ ok: true });
      return false;
    }

    if (msg.type === "STOP_POLL") {
      if (typeof msg.deviceCode === "string") void cancelPoll(msg.deviceCode);
      sendResponse({ ok: true });
      return false;
    }

    if (msg.type === RESUME_POLL) {
      resumePoll().then((waiting) => sendResponse({ waiting }));
      return true; // async
    }

    if (msg.type === PAGE_CARD_LOOKUP) {
      handlePageLookup(msg, sender)
        .then((res) => sendResponse(res))
        .catch(() => sendResponse({ entry: null }));
      return true; // async
    }

    // Save from the "On Update Night" card: the page that sent it, top frame only.
    // It counts as a page save, a source the live API already takes.
    if (msg.type === PAGE_CARD_SAVE) {
      const tab = sender.tab;
      if (!tab || typeof tab.id !== "number" || sender.frameId !== 0 || typeof sender.url !== "string") {
        sendResponse({ ok: false });
        return false;
      }
      startSave("page", { id: tab.id, url: sender.url, title: tab.title }, { pageUrl: sender.url }, "context-page")
        .then(() => sendResponse({ ok: true }))
        .catch(() => sendResponse({ ok: false }));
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
      handleToastAction(msg as ToastActionMessage, sender.tab)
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
