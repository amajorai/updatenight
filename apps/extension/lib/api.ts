import { API_BASE } from "./config";
import { keepSending } from "./keep-sending";
import { getToken } from "./storage";
import type { Entry, NewsItem, SavedEntry } from "./types";

export { API_BASE };

/** An answer from the API that is not a success, with its status. */
export class ApiError extends Error {
  readonly status: number;

  constructor(status: number, message: string) {
    super(message);
    this.name = "ApiError";
    this.status = status;
  }
}

/**
 * Does this failed session check mean the sign-in is over? Only when the
 * server refuses it. No network, a busy server or a server fault say nothing
 * about the sign-in, and the new tab page asks far more often than the popup.
 */
export function endsSignIn(error: unknown): boolean {
  return error instanceof ApiError && (error.status === 401 || error.status === 403);
}

/** How long to wait for an answer before it counts as failed. */
const TIMEOUT_MS = 15_000;

interface RequestOptions extends RequestInit {
  /** Leave the sign-in out, so the call is not tied to the account. */
  anonymous?: boolean;
}

async function request<T>(
  path: string,
  { anonymous = false, ...options }: RequestOptions = {}
): Promise<T> {
  const token = anonymous ? null : await getToken();
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    ...((options.headers as Record<string, string>) ?? {}),
  };
  if (token) {
    headers["Authorization"] = `Bearer ${token}`;
  }
  const signal = options.signal ?? AbortSignal.timeout(TIMEOUT_MS);
  const res = await fetch(`${API_BASE}${path}`, { ...options, headers, signal });
  if (!res.ok) {
    const err = await res.json().catch(() => ({ error: res.statusText }));
    throw new ApiError(res.status, (err as { error?: string }).error ?? res.statusText);
  }
  return res.json() as Promise<T>;
}

/** The session of the stored sign-in, or null when the server knows none for it. */
export async function getSession() {
  return request<null | {
    session: { id: string } | null;
    user: {
      id: string;
      email: string;
      name: string | null;
      image: string | null;
      role: string;
    } | null;
  }>("/api/auth/get-session");
}

export async function searchEntries(q: string, kind?: string) {
  return request<{ items: Entry[]; total: number; blurred: boolean }>(
    "/api/search",
    {
      method: "POST",
      body: JSON.stringify({ q, kind: kind || undefined, limit: 20 }),
    }
  );
}

export async function getNews(days = 7, options?: RequestOptions) {
  return request<{ items: NewsItem[]; total: number }>(
    `/api/news?days=${days}&limit=30`,
    options
  );
}

/** Stories from the whole archive that have these words. */
export async function searchNews(q: string, limit = 6) {
  const params = new URLSearchParams({ q, limit: String(limit) });
  return request<{ items: NewsItem[] }>(`/api/news?${params}`);
}

/** The newest tools in the directory. */
export async function getNewTools(limit = 5, options?: RequestOptions) {
  return request<{ items: Entry[] }>(
    `/api/entries?kind=tool&sort=newest&withTotal=false&limit=${limit}`,
    options
  );
}

export async function saveEntry(entryId: string) {
  const body = JSON.stringify({ entryId, tags: [] });
  return request<SavedEntry>("/api/library/saves", { method: "POST", body, ...keepSending(body) });
}

/** Which of these entries are saved already. */
export async function getSavedEntryIds(entryIds: string[]): Promise<string[]> {
  if (entryIds.length === 0) return [];
  const { saves } = await request<{ saves?: { entryId: string }[] }>(
    `/api/library/saves/check?entryIds=${encodeURIComponent(entryIds.join(","))}`
  );
  return (saves ?? []).map((save) => save.entryId);
}

export async function unsaveByEntryId(entryId: string) {
  return request<{ ok: boolean }>(
    `/api/library/saves/by-entry/${entryId}`,
    { method: "DELETE", ...keepSending(null) }
  );
}

export async function checkSaved(entryId: string) {
  return request<{ saved: boolean; saveId?: string }>(
    `/api/library/saves/check?entryId=${encodeURIComponent(entryId)}`
  );
}

/**
 * Is any of these addresses listed? Sent without the sign-in or cookies, so
 * the check is not tied to the account. The API keeps nothing from it.
 */
export async function lookupUrls(urls: string[]): Promise<{ items: Entry[] }> {
  const res = await fetch(`${API_BASE}/api/entries/lookup`, {
    method: "POST",
    credentials: "omit",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ urls }),
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (!res.ok) throw new Error(`Lookup failed (${res.status})`);
  return res.json() as Promise<{ items: Entry[] }>;
}
