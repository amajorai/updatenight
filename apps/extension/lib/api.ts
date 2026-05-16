import { getToken } from "./storage";
import type { ChatResult, Entry, NewsItem, SavedEntry } from "./types";

export const API_BASE = "https://server.updatenight.com";
export const WEB_BASE = "https://updatenight.com";

async function request<T>(
  path: string,
  options: RequestInit = {}
): Promise<T> {
  const token = await getToken();
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    ...((options.headers as Record<string, string>) ?? {}),
  };
  if (token) {
    headers["Authorization"] = `Bearer ${token}`;
  }
  const res = await fetch(`${API_BASE}${path}`, { ...options, headers });
  if (!res.ok) {
    const err = await res.json().catch(() => ({ error: res.statusText }));
    throw new Error((err as { error?: string }).error ?? res.statusText);
  }
  return res.json() as Promise<T>;
}

export async function getSession() {
  return request<{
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

export async function getNews(days = 7) {
  return request<{ items: NewsItem[]; total: number }>(
    `/api/news?days=${days}&limit=30`
  );
}

export async function chatWithCatalog(query: string) {
  return request<ChatResult>("/api/chat", {
    method: "POST",
    body: JSON.stringify({ query }),
  });
}

export async function getLibrary() {
  return request<SavedEntry[]>("/api/library");
}

export async function saveEntry(entryId: string) {
  return request<SavedEntry>("/api/library/saves", {
    method: "POST",
    body: JSON.stringify({ entryId, tags: [] }),
  });
}

export async function unsaveByEntryId(entryId: string) {
  return request<{ ok: boolean }>(
    `/api/library/saves/by-entry/${entryId}`,
    { method: "DELETE" }
  );
}

export async function checkSaved(entryId: string) {
  return request<{ saved: boolean; saveId?: string }>(
    `/api/library/saves/check?entryId=${encodeURIComponent(entryId)}`
  );
}

export async function lookupUrls(urls: string[]) {
  return request<{ items: Entry[] }>("/api/entries/lookup", {
    method: "POST",
    body: JSON.stringify({ urls }),
  });
}

export async function ingestUrl(url: string) {
  return request<{ ok: boolean }>("/api/ingest/url", {
    method: "POST",
    body: JSON.stringify({ url }),
  });
}
