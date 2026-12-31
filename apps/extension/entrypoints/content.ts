import { normalizeCatalogUrl } from "@/lib/catalog";
import { attachLinkHint } from "@/lib/link-hint";
import { isPublicPage, PAGE_CARD_LOOKUP, type PageLookupAnswer } from "@/lib/page-card";
import { removePageCard, showPageCard } from "@/lib/page-card-view";
import { readPageMeta } from "@/lib/page-meta";
import { getSettings } from "@/lib/settings";
import {
  type ContextTarget,
  READ_CONTEXT_TARGET,
  READ_PAGE_META,
  type SaveToastMessage,
} from "@/lib/save-messages";
import { showSaveToast } from "@/lib/save-toast";

let lastContextTarget: ContextTarget = { linkText: null, linkUrl: null, imageAlt: null, imageUrl: null };

function listenForSaves() {
  // Remember what was under the pointer at the last right-click, so a saved
  // link keeps its words and a saved image keeps its alt text.
  document.addEventListener(
    "contextmenu",
    (event) => {
      const node = event.target instanceof Element ? event.target : null;
      const link = node?.closest("a[href]");
      const image = node?.closest("img");
      lastContextTarget = {
        linkText: link?.textContent?.replace(/\s+/g, " ").trim().slice(0, 300) || link?.getAttribute("aria-label") || null,
        linkUrl: link instanceof HTMLAnchorElement ? link.href : null,
        imageAlt: image?.getAttribute("alt")?.trim().slice(0, 300) || null,
        imageUrl: image?.currentSrc || image?.src || null,
      };
    },
    true
  );

  browser.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
    if (msg?.type === READ_PAGE_META) {
      try {
        sendResponse({ meta: readPageMeta() });
      } catch {
        sendResponse({ meta: null });
      }
      return false;
    }
    if (msg?.type === READ_CONTEXT_TARGET) {
      sendResponse(lastContextTarget);
      return false;
    }
    if (msg?.type === "UN_SAVE_TOAST") {
      // Only the top frame draws the toast.
      if (window !== window.top) return false;
      try {
        showSaveToast(msg as SaveToastMessage);
        sendResponse({ shown: true });
      } catch {
        sendResponse({ shown: false });
      }
      return false;
    }
    return false;
  });
}

export default defineContentScript({
  matches: ["<all_urls>"],
  main() {
    listenForSaves();
    // The card and the link marks belong to the page itself, not its frames.
    if (window !== window.top) return;
    void getSettings()
      .then((settings) => {
        if (settings.pageCard) {
          void checkThisPage();
          watchAddress();
        }
        if (settings.linkHints) scheduleLinkScan();
      })
      .catch(() => undefined);
  },
});

interface CatalogEntry {
  _id: string;
  name: string;
  tagline: string;
  kind: string;
  slug: string;
  homepageUrl: string;
}

let lastCheckedUrl = "";

/** Asks whether this page is listed, and draws the card if it is. */
async function checkThisPage() {
  const url = normalizeCatalogUrl(location.href);
  if (url === lastCheckedUrl) return;
  lastCheckedUrl = url;
  removePageCard();
  if (!isPublicPage(url)) return;
  let meta: ReturnType<typeof readPageMeta> | null = null;
  try {
    meta = readPageMeta();
  } catch {}
  const canonical = meta?.canonicalUrl ? normalizeCatalogUrl(meta.canonicalUrl) : null;
  const answer = (await browser.runtime
    .sendMessage({ type: PAGE_CARD_LOOKUP, url, canonicalUrl: canonical })
    .catch(() => null)) as PageLookupAnswer | null;
  // A single-page site can be on another page by now: that page has its own check.
  if (url !== lastCheckedUrl) return;
  if (!answer?.entry || answer.dismissed) return;
  showPageCard(answer.entry, { favicon: meta?.favicon ?? null });
}

// Single-page sites change the address without a new page load.
let pathWatch: ReturnType<typeof setInterval> | null = null;
function watchAddress() {
  if (pathWatch) return;
  pathWatch = setInterval(() => {
    if (normalizeCatalogUrl(location.href) !== lastCheckedUrl) void checkThisPage();
  }, 1500);
}

function scheduleLinkScan() {
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", runLinkScan);
  } else {
    setTimeout(runLinkScan, 500);
  }
}

const tooltipCache = new Map<string, CatalogEntry | null>();

async function runLinkScan() {
  const anchors = Array.from(document.querySelectorAll<HTMLAnchorElement>("a[href]"));
  const urlToAnchors = new Map<string, HTMLAnchorElement[]>();

  for (const a of anchors) {
    try {
      const url = normalizeCatalogUrl(a.href);
      if (!url.startsWith("http")) continue;
      if (!urlToAnchors.has(url)) urlToAnchors.set(url, []);
      urlToAnchors.get(url)!.push(a);
    } catch {}
  }

  const urlsToCheck = Array.from(urlToAnchors.keys())
    .filter((u) => !tooltipCache.has(u))
    .slice(0, 30);

  if (urlsToCheck.length === 0) {
    attachTooltips(urlToAnchors);
    return;
  }

  const res = await browser.runtime.sendMessage({
    type: "BATCH_LOOKUP",
    urls: urlsToCheck,
  }).catch(() => ({ items: [] })) as { items: CatalogEntry[] };

  const entryByUrl = new Map((res.items ?? []).map((e) => [normalizeCatalogUrl(e.homepageUrl), e]));

  for (const url of urlsToCheck) {
    tooltipCache.set(url, entryByUrl.get(url) ?? null);
  }

  attachTooltips(urlToAnchors);
}

function attachTooltips(urlToAnchors: Map<string, HTMLAnchorElement[]>) {
  for (const [url, anchors] of urlToAnchors) {
    const entry = tooltipCache.get(url);
    if (!entry) continue;
    for (const a of anchors) {
      if (a.dataset.unTooltip) continue;
      a.dataset.unTooltip = "1";
      attachLinkHint(a, entry);
    }
  }
}
