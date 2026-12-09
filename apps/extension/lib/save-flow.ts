// Steps shared by the popup save view and the background saves (context
// menus, keyboard shortcut): read a tab, find its directory entry, build the
// request body.

import { lookupUrls } from "./api";
import { normalizeCatalogUrl } from "./catalog";
import {
  cleanTitle,
  detectSaveType,
  metaFromTab,
  type PageMeta,
  readPageMeta,
  typeFromEntryKind,
} from "./page-meta";
import type { SaveItemInput, SaveSource } from "./self-library";
import type { Entry } from "./types";

export interface TabLike {
  id?: number;
  url?: string;
  title?: string;
  favIconUrl?: string;
}

/** A directory entry as POST /api/entries/lookup answers it (logo is optional, see contract). */
export type DirectoryMatch = Pick<Entry, "_id" | "kind" | "slug" | "name" | "tagline" | "homepageUrl"> & {
  ogImage?: string | null;
  logo?: string | null;
};

/**
 * The page's metadata: from the content script first, then an injected
 * script (activeTab), then whatever the tab itself knows.
 */
export async function readTabMeta(tab: TabLike): Promise<PageMeta> {
  if (typeof tab.id === "number") {
    try {
      const res = (await browser.tabs.sendMessage(tab.id, { type: "READ_PAGE_META" })) as
        | { meta?: PageMeta }
        | undefined;
      if (res?.meta?.url) return res.meta;
    } catch {}
    try {
      const [result] = await browser.scripting.executeScript({
        target: { tabId: tab.id },
        func: readPageMeta,
      });
      const meta = result?.result as PageMeta | undefined;
      if (meta?.url) return meta;
    } catch {}
  }
  return metaFromTab(tab);
}

function lookupCandidates(meta: Pick<PageMeta, "url" | "canonicalUrl">): string[] {
  const out = new Set<string>();
  for (const raw of [meta.url, meta.canonicalUrl]) {
    if (!raw) continue;
    try {
      const url = new URL(raw);
      url.hash = "";
      const bare = normalizeCatalogUrl(url.href);
      out.add(bare);
      out.add(`${bare}/`);
      const withoutQuery = normalizeCatalogUrl(`${url.origin}${url.pathname}`);
      out.add(withoutQuery);
      out.add(`${withoutQuery}/`);
      const host = url.hostname.startsWith("www.") ? url.hostname.slice(4) : `www.${url.hostname}`;
      out.add(normalizeCatalogUrl(`${url.protocol}//${host}${url.pathname}`));
    } catch {}
  }
  return Array.from(out).slice(0, 30);
}

/** The public directory entry whose homepage is this page, if any. Never throws. */
export async function findDirectoryEntry(
  meta: Pick<PageMeta, "url" | "canonicalUrl">
): Promise<DirectoryMatch | null> {
  const urls = lookupCandidates(meta);
  if (urls.length === 0) return null;
  try {
    const res = await lookupUrls(urls);
    const items = (res.items ?? []) as DirectoryMatch[];
    return items.find((item) => item && item._id && item.name) ?? null;
  } catch {
    return null;
  }
}

export interface SaveDraft {
  title: string;
  description: string;
  cover: string | null;
  type: SaveItemInput["type"];
  tags: string[];
  note: string;
  folderId: string | null;
}

export function draftFromMeta(meta: PageMeta, entry: DirectoryMatch | null): SaveDraft {
  return {
    title: cleanTitle(meta) || meta.url,
    description: meta.description,
    cover: meta.cover,
    type: typeFromEntryKind(entry?.kind) ?? detectSaveType(meta),
    tags: [],
    note: "",
    folderId: null,
  };
}

export function buildSaveInput(
  meta: PageMeta,
  draft: SaveDraft,
  source: SaveSource,
  extra: { entryId?: string | null; selection?: string | null; imageUrl?: string | null; url?: string } = {}
): SaveItemInput {
  return {
    url: extra.url ?? meta.url,
    canonicalUrl: extra.url ? null : meta.canonicalUrl,
    title: draft.title.trim() || meta.url,
    description: draft.description.trim(),
    cover: draft.cover,
    favicon: meta.favicon,
    siteName: meta.siteName,
    type: draft.type,
    tags: draft.tags,
    note: draft.note.trim(),
    folderId: draft.folderId,
    entryId: extra.entryId ?? null,
    selection: extra.selection ?? null,
    imageUrl: extra.imageUrl ?? null,
    source,
  };
}
