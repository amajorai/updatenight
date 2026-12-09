import {
	escapeCatalogText,
	getCatalogEntryUrl,
	normalizeCatalogUrl,
} from "@/lib/catalog";
import { readPageMeta } from "@/lib/page-meta";
import {
  type ContextTarget,
  READ_CONTEXT_TARGET,
  READ_PAGE_META,
  type SaveToastMessage,
} from "@/lib/save-messages";
import { showSaveToast } from "@/lib/save-toast";

let lastContextTarget: ContextTarget = { linkText: null, imageAlt: null };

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
        imageAlt: image?.getAttribute("alt")?.trim().slice(0, 300) || null,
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

    const currentUrl = normalizeCatalogUrl(window.location.href);

    // 1. Check if this page is in the catalog
    browser.runtime.sendMessage({ type: "LOOKUP_URL", url: currentUrl }).then(
      (res: { entry?: CatalogEntry | null }) => {
        if (res?.entry) {
          injectCatalogBadge(res.entry);
        }
      }
    );

    // 2. Batch-lookup links on the page for link enrichment
    scheduleLinkScan();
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

function injectCatalogBadge(entry: CatalogEntry) {
  if (document.getElementById("un-catalog-badge")) return;
  const entryUrl = getCatalogEntryUrl(entry.kind, entry.slug);
  if (!entryUrl) return;

  const badge = document.createElement("div");
  badge.id = "un-catalog-badge";
  badge.setAttribute("role", "link");
  badge.tabIndex = 0;
  badge.setAttribute("aria-label", `Open ${entry.name} in Update Night`);
  badge.innerHTML = `
    <span style="font-size:10px;font-weight:700;letter-spacing:0.05em;color:#a78bfa;text-transform:uppercase;margin-right:6px;">Update Night</span>
    <span style="font-size:11px;font-weight:600;color:#fff;">${escapeCatalogText(entry.name)}</span>
    <span style="font-size:11px;color:#a1a1aa;margin-left:6px;">${escapeCatalogText(entry.tagline)}</span>
    <span style="display:inline-block;font-size:9px;font-weight:700;text-transform:uppercase;letter-spacing:0.05em;background:rgba(124,58,237,0.2);color:#a78bfa;padding:2px 6px;border-radius:3px;margin-left:8px;">${escapeCatalogText(entry.kind)}</span>
  `;
  Object.assign(badge.style, {
    position: "fixed",
    bottom: "16px",
    right: "16px",
    zIndex: "2147483647",
    background: "#111111",
    border: "1px solid #7c3aed",
    borderRadius: "8px",
    padding: "8px 12px",
    display: "flex",
    alignItems: "center",
    boxShadow: "0 4px 20px rgba(0,0,0,0.5)",
    cursor: "pointer",
    maxWidth: "380px",
  });

  badge.addEventListener("click", () => {
    window.open(entryUrl, "_blank", "noopener,noreferrer");
  });
  badge.addEventListener("keydown", (event) => {
    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      window.open(entryUrl, "_blank", "noopener,noreferrer");
    }
  });

  // Close button
  const close = document.createElement("button");
  close.textContent = "×";
  Object.assign(close.style, {
    background: "none",
    border: "none",
    color: "#52525b",
    fontSize: "16px",
    cursor: "pointer",
    marginLeft: "8px",
    padding: "0 2px",
    lineHeight: "1",
  });
  close.addEventListener("click", (e) => {
    e.stopPropagation();
    badge.remove();
  });
  badge.appendChild(close);

  document.body.appendChild(badge);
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
      attachLinkTooltip(a, entry);
    }
  }
}

function attachLinkTooltip(a: HTMLAnchorElement, entry: CatalogEntry) {
  let tooltip: HTMLDivElement | null = null;

  a.addEventListener("mouseenter", () => {
    tooltip = document.createElement("div");
    tooltip.innerHTML = `
      <div style="font-size:10px;font-weight:700;color:#a78bfa;text-transform:uppercase;letter-spacing:0.05em;margin-bottom:3px;">
        Update Night · ${escapeCatalogText(entry.kind)}
      </div>
      <div style="font-size:12px;font-weight:600;color:#fff;">${escapeCatalogText(entry.name)}</div>
      <div style="font-size:11px;color:#a1a1aa;margin-top:2px;">${escapeCatalogText(entry.tagline)}</div>
    `;
    Object.assign(tooltip.style, {
      position: "fixed",
      zIndex: "2147483647",
      background: "#111111",
      border: "1px solid #2a2a2a",
      borderRadius: "8px",
      padding: "10px 12px",
      boxShadow: "0 8px 32px rgba(0,0,0,0.6)",
      maxWidth: "280px",
      pointerEvents: "none",
    });

    document.body.appendChild(tooltip);

    const rect = a.getBoundingClientRect();
    const tw = tooltip.offsetWidth;
    let left = rect.left + rect.width / 2 - tw / 2;
    left = Math.max(8, Math.min(left, window.innerWidth - tw - 8));
    tooltip.style.left = `${left}px`;
    tooltip.style.top = `${rect.bottom + 6}px`;
  });

  a.addEventListener("mouseleave", () => {
    tooltip?.remove();
    tooltip = null;
  });
}
