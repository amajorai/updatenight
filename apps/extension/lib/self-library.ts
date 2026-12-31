// Client of the private library routes (contract:
// apps/web/docs/self-library-contract-extension.md; API:
// packages/api/src/routes/me-library.ts). Used by the popup and by the
// background worker. Nothing here pretends to succeed: a 404, a server error
// or no network all come back as a LibraryApiError.

import { API_BASE, WEB_BASE } from "./config";
import { keepSending } from "./keep-sending";
import type { SaveType } from "./page-meta";
import { getToken } from "./storage";

export const LIBRARY_URL = `${WEB_BASE}/library`;

export type SaveSource =
  | "popup"
  | "context-page"
  | "context-link"
  | "context-image"
  | "context-selection"
  | "shortcut";

export interface LibraryFolder {
  _id: string;
  name: string;
  itemCount?: number;
}

export interface LibraryItem {
  _id: string;
  url: string;
  canonicalUrl: string | null;
  title: string;
  description: string;
  cover: string | null;
  favicon: string | null;
  siteName: string | null;
  type: SaveType;
  tags: string[];
  note: string;
  folderId: string | null;
  folder: { _id: string; name: string } | null;
  entryId: string | null;
  entry: { _id: string; kind: string; slug: string; name: string; logo: string | null } | null;
  selection: string | null;
  imageUrl: string | null;
  private: true;
  source: SaveSource;
  createdAt: string;
  updatedAt: string;
}

export interface SaveItemInput {
  url: string;
  canonicalUrl?: string | null;
  title: string;
  description: string;
  cover: string | null;
  favicon?: string | null;
  siteName?: string | null;
  type: SaveType;
  tags: string[];
  note: string;
  folderId: string | null;
  entryId?: string | null;
  selection?: string | null;
  imageUrl?: string | null;
  source: SaveSource;
}

export type LibraryErrorReason =
  | "offline"
  | "network"
  | "not-found"
  | "unauthorized"
  | "limit"
  | "no-room"
  | "too-long"
  | "server"
  | "invalid";

export class LibraryApiError extends Error {
  readonly reason: LibraryErrorReason;
  readonly status: number;

  constructor(reason: LibraryErrorReason, status: number, message: string) {
    super(message);
    this.name = "LibraryApiError";
    this.reason = reason;
    this.status = status;
  }
}

/** How long to wait for an answer before it counts as failed. */
const TIMEOUT_MS = 20_000;

function isOffline(): boolean {
  return typeof navigator !== "undefined" && navigator.onLine === false;
}

async function call(path: string, init: RequestInit = {}): Promise<Response> {
  if (isOffline()) {
    throw new LibraryApiError("offline", 0, "You are offline.");
  }
  const token = await getToken();
  if (!token) {
    throw new LibraryApiError("unauthorized", 401, "Sign in to save.");
  }
  let res: Response;
  try {
    res = await fetch(`${API_BASE}${path}`, {
      ...init,
      ...(init.method ? keepSending(init.body) : {}),
      headers: {
        Accept: "application/json",
        ...(init.body ? { "Content-Type": "application/json" } : {}),
        Authorization: `Bearer ${token}`,
      },
      signal: init.signal ?? AbortSignal.timeout(TIMEOUT_MS),
    });
  } catch {
    throw new LibraryApiError(isOffline() ? "offline" : "network", 0, "Update Night did not answer.");
  }
  if (res.ok) return res;

  let message = res.statusText || `Error ${res.status}`;
  try {
    const body = (await res.json()) as { error?: unknown };
    if (typeof body.error === "string" && body.error) message = body.error;
  } catch {}
  const reason: LibraryErrorReason =
    res.status === 404
      ? "not-found"
      : res.status === 401 || res.status === 403
        ? "unauthorized"
        : res.status === 402 || res.status === 429
          ? "limit"
          : "server";
  throw new LibraryApiError(reason, res.status, message);
}

function isItem(value: unknown): value is LibraryItem {
  if (typeof value !== "object" || value === null) return false;
  const item = value as Record<string, unknown>;
  return typeof item._id === "string" && item._id.length > 0 && typeof item.url === "string";
}

function invalid(): LibraryApiError {
  return new LibraryApiError("invalid", 200, "Update Night answered in a shape the extension does not know.");
}

/** GET /api/me/library/lookup?url= : the saved item for this address, or null. */
export async function lookupLibraryItem(url: string): Promise<LibraryItem | null> {
  const res = await call(`/api/me/library/lookup?url=${encodeURIComponent(url)}`);
  const body = (await res.json().catch(() => null)) as { item?: unknown } | null;
  if (!body || !("item" in body)) throw invalid();
  if (body.item === null) return null;
  if (!isItem(body.item)) throw invalid();
  return body.item;
}

/** What a page that is saved already had no room for, in plain words. */
function noRoom(parts: unknown[]): LibraryApiError {
  const words = parts.includes("image")
    ? "This page is already in Saved with another picture, and a save holds one. The new picture was not added."
    : "This page is already in Saved, and its save is full. Not all of the new text or tags were added. Make them shorter and try again.";
  return new LibraryApiError("no-room", 200, words);
}

export interface SaveResult {
  item: LibraryItem;
  /** False when the page was saved already. */
  created: boolean;
  /** A page that was saved already now also has what was new in this save. */
  added: boolean;
}

/** The longest address the API keeps (URL_MAX in packages/api/src/lib/library-items.ts). */
const URL_MAX = 2048;

/** POST /api/me/library/items : saves the page, or adds what is new to the save that is there. */
export async function saveLibraryItem(input: SaveItemInput): Promise<SaveResult> {
  if (input.url.length > URL_MAX) {
    throw new LibraryApiError("too-long", 0, "The address is too long to save.");
  }
  const res = await call("/api/me/library/items", {
    method: "POST",
    body: JSON.stringify(input),
  });
  const body = (await res.json().catch(() => null)) as {
    item?: unknown;
    created?: unknown;
    added?: unknown;
    notAdded?: unknown;
  } | null;
  if (!body || !isItem(body.item)) throw invalid();
  if (Array.isArray(body.notAdded) && body.notAdded.length > 0) throw noRoom(body.notAdded);
  return { item: body.item, created: body.created !== false, added: body.added === true };
}

/** GET /api/me/library/items : the newest saves, or the ones matching q. */
export async function listLibraryItems(q = "", limit = 20): Promise<LibraryItem[]> {
  const params = new URLSearchParams({ limit: String(limit) });
  if (q.trim()) params.set("q", q.trim().slice(0, 200));
  const res = await call(`/api/me/library/items?${params}`);
  const body = (await res.json().catch(() => null)) as { items?: unknown } | null;
  if (!body || !Array.isArray(body.items)) throw invalid();
  return body.items.filter(isItem);
}

/** GET /api/library : the tools saved with a bookmark in the directory, newest first. */
export async function listBookmarks(): Promise<Record<string, unknown>[]> {
  const res = await call("/api/library");
  const body = (await res.json().catch(() => null)) as unknown;
  if (!Array.isArray(body)) throw invalid();
  return body.filter((save) => typeof save === "object" && save !== null);
}

/**
 * DELETE /api/me/library/items/:id : the Undo of a save. A 404 means it is
 * gone already (removed on the website, or by an Undo whose answer got lost).
 */
export async function deleteLibraryItem(id: string): Promise<void> {
  try {
    await call(`/api/me/library/items/${encodeURIComponent(id)}`, { method: "DELETE" });
  } catch (error) {
    if (!(error instanceof LibraryApiError && error.reason === "not-found")) throw error;
  }
}

/**
 * GET /api/me/folders : the person's folders. While that route is missing
 * (404), the folders come from the route the web library uses today,
 * GET /api/library/collections, which answers the same Collection documents.
 */
export async function listFolders(): Promise<LibraryFolder[]> {
  const toFolders = (list: unknown): LibraryFolder[] =>
    Array.isArray(list)
      ? list
          .filter(
            (f): f is LibraryFolder =>
              typeof f === "object" && f !== null && typeof (f as LibraryFolder)._id === "string" && typeof (f as LibraryFolder).name === "string"
          )
          .map((f) => ({ _id: f._id, name: f.name, itemCount: f.itemCount }))
      : [];
  try {
    const res = await call("/api/me/folders");
    const body = (await res.json().catch(() => null)) as { folders?: unknown } | null;
    if (!body || !Array.isArray(body.folders)) throw invalid();
    return toFolders(body.folders);
  } catch (error) {
    if (error instanceof LibraryApiError && error.reason === "not-found") {
      const res = await call("/api/library/collections");
      return toFolders(await res.json().catch(() => null));
    }
    throw error;
  }
}

/** Can the very same save go through the next time? */
export function canSaveAgain(error: unknown): boolean {
  return !(error instanceof LibraryApiError && (error.reason === "no-room" || error.reason === "too-long"));
}

/** Plain words for a failed save. */
export function describeLibraryError(error: unknown): { title: string; detail: string } {
  if (!(error instanceof LibraryApiError)) {
    return { title: "Could not save", detail: "Something went wrong. Nothing was saved." };
  }
  switch (error.reason) {
    case "offline":
      return {
        title: "You are offline",
        detail: "Nothing is saved until you are back online. Your edits stay here.",
      };
    case "network":
      return { title: "Could not save", detail: "Update Night did not answer. Try again: a page is never saved twice." };
    case "not-found":
      return {
        title: "Could not save",
        detail: "Update Night could not find what this save needs (404). Nothing was saved.",
      };
    case "unauthorized":
      return { title: "Sign in again", detail: "Your sign-in has ended. Nothing was saved." };
    case "limit":
      return { title: "Saved is full", detail: `${error.message} Nothing was saved.` };
    case "no-room":
      return { title: "Not all of it was added", detail: error.message };
    case "too-long":
      return {
        title: "Could not save",
        detail: "This address is too long. Saved keeps addresses of up to 2,048 characters. Nothing was saved.",
      };
    case "invalid":
      return { title: "Could not save", detail: "The answer from Update Night was not a saved item. Nothing was saved." };
    default:
      return {
        title: "Could not save",
        detail: `Update Night answered with an error (${error.status}). Nothing was saved.`,
      };
  }
}

/** Plain words for a list of saves that did not load. */
export function describeLoadError(error: unknown): string {
  if (error instanceof LibraryApiError && error.reason === "offline") {
    return "You are offline. Your saves load when you are back online.";
  }
  return "Your saves could not load. Try again.";
}

const FOLDER_KEY = "un_save_folder";

export async function getLastFolder(): Promise<string | null> {
  const result = await browser.storage.local.get(FOLDER_KEY);
  return (result[FOLDER_KEY] as string) ?? null;
}

export async function setLastFolder(folderId: string | null): Promise<void> {
  if (folderId) await browser.storage.local.set({ [FOLDER_KEY]: folderId });
  else await browser.storage.local.remove(FOLDER_KEY);
}
