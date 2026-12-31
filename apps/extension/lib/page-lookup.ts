// The background half of the "On Update Night" card: is the page the person
// is on listed in the directory? Only the page address goes out (no query, no
// #part), and only while the card is on in the options. Answers are kept for
// the session.

import { lookupUrls } from "./api";
import { normalizeCatalogUrl } from "./catalog";
import { isOwnSite } from "./config";
import { isDismissed, isPublicPage, type PageCardEntry } from "./page-card";
import { askDirectory } from "./save-flow";
import { getSettings } from "./settings";
import type { Browser } from "wxt/browser";


const lookupCache = new Map<string, PageCardEntry | null>();
/** Tabs whose page is listed, so the toolbar badge comes back after a save badge. */
export const listedTabs = new Set<number>();
/** What the toolbar button shows on a listed page. */
export const LISTED_MARK = "On";

function cacheLookup(key: string, entry: PageCardEntry | null) {
  lookupCache.set(key, entry);
  while (lookupCache.size > 300) {
    const oldest = lookupCache.keys().next().value;
    if (oldest === undefined) break;
    lookupCache.delete(oldest);
  }
}

async function lookupPage(url: string, canonicalUrl: string | null): Promise<PageCardEntry | null> {
  const key = `${url} ${canonicalUrl ?? ""}`;
  if (lookupCache.has(key)) return lookupCache.get(key) ?? null;
  try {
    const entry = (await askDirectory({ url, canonicalUrl })) as PageCardEntry | null;
    cacheLookup(key, entry);
    return entry;
  } catch {
    // No answer is not "not listed": the next visit asks again.
    return null;
  }
}

export async function setListedBadge(tabId: number, listed: boolean) {
  if (listed) listedTabs.add(tabId);
  else listedTabs.delete(tabId);
  try {
    await browser.action.setBadgeBackgroundColor({ tabId, color: "#171717" });
    await browser.action.setBadgeText({ tabId, text: listed ? LISTED_MARK : "" });
    await browser.action.setTitle({ tabId, title: listed ? "Update Night. This site is on Update Night." : "Update Night" });
  } catch {}
}

export async function handlePageLookup(msg: { url?: unknown; canonicalUrl?: unknown }, sender: Browser.runtime.MessageSender) {
  const tabId = sender.tab?.id;
  const url = typeof msg.url === "string" ? msg.url : "";
  const canonicalUrl = typeof msg.canonicalUrl === "string" ? msg.canonicalUrl : null;
  if (typeof tabId !== "number" || sender.frameId !== 0 || !isPublicPage(url) || isOwnSite(url)) {
    return { entry: null };
  }
  const settings = await getSettings();
  if (!settings.pageCard) {
    await setListedBadge(tabId, false);
    return { entry: null };
  }
  const entry = await lookupPage(url, canonicalUrl && isPublicPage(canonicalUrl) ? canonicalUrl : null);
  await setListedBadge(tabId, Boolean(entry));
  if (!entry) return { entry: null };
  return { entry, dismissed: await isDismissed(entry._id) };
}

export async function batchLookup(urls: unknown) {
  if (!Array.isArray(urls)) return [];
  const settings = await getSettings();
  if (!settings.linkHints) return [];
  // Address and path only, like the page check: no query, no #part.
  const clean = [
    ...new Set(urls.filter((u): u is string => typeof u === "string" && isPublicPage(u) && !isOwnSite(u)).map(normalizeCatalogUrl)),
  ].slice(0, 30);
  if (clean.length === 0) return [];
  try {
    return (await lookupUrls(clean)).items ?? [];
  } catch {
    return [];
  }
}
