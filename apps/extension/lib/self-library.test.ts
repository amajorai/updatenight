import { afterAll, beforeEach, describe, expect, it, mock } from "bun:test";
import type { PageMeta } from "./page-meta";

// The extension's client of the private library (/api/me/library/*,
// /api/me/folders) and the body a save sends. fetch and the stored sign-in
// are stand-ins.

const originalFetch = globalThis.fetch;
let token: string | null = "extension-token";
const getToken = mock(async () => token);
mock.module("./storage", () => ({ getToken }));

const {
  canSaveAgain,
  deleteLibraryItem,
  describeLibraryError,
  describeLoadError,
  LibraryApiError,
  listFolders,
  lookupLibraryItem,
  saveLibraryItem,
} = await import("./self-library.ts");
const { buildSaveInput, draftFromMeta, findDirectoryEntry } = await import("./save-flow.ts");

const API = "https://api.updatenight.com";

const item = {
  _id: "66dd00000000000000000001",
  url: "https://github.com/astral-sh/uv",
  canonicalUrl: null,
  title: "astral-sh/uv",
  description: "",
  cover: null,
  favicon: null,
  siteName: "GitHub",
  type: "repo",
  tags: [],
  note: "",
  folderId: null,
  folder: null,
  entryId: null,
  entry: null,
  selection: null,
  imageUrl: null,
  private: true,
  source: "popup",
  createdAt: "2026-12-12T00:00:00.000Z",
  updatedAt: "2026-12-12T00:00:00.000Z",
};

const meta: PageMeta = {
  url: "https://github.com/astral-sh/uv",
  canonicalUrl: "https://github.com/astral-sh/uv",
  title: "GitHub - astral-sh/uv: An extremely fast Python package manager",
  description: "An extremely fast Python package manager.",
  cover: "https://opengraph.githubassets.com/1/astral-sh/uv",
  favicon: "https://github.githubassets.com/favicons/favicon.png",
  siteName: "GitHub",
  ogType: "object",
  publishedTime: null,
  keywords: [],
  articleLike: false,
  selection: "",
};

type Call = { url: string; init: RequestInit };
let calls: Call[] = [];

function answer(status: number, body?: unknown) {
  globalThis.fetch = Object.assign(
    mock(async (input: RequestInfo | URL, init?: RequestInit) => {
      calls.push({ url: String(input), init: init ?? {} });
      return new Response(body === undefined ? null : JSON.stringify(body), { status });
    }),
    { preconnect: () => undefined }
  );
}

function answers(...replies: [number, unknown][]) {
  let index = 0;
  globalThis.fetch = Object.assign(
    mock(async (input: RequestInfo | URL, init?: RequestInit) => {
      calls.push({ url: String(input), init: init ?? {} });
      const [status, body] = replies[index++] ?? [500, { error: "no reply" }];
      return new Response(JSON.stringify(body), { status });
    }),
    { preconnect: () => undefined }
  );
}

async function failure(run: () => Promise<unknown>) {
  try {
    await run();
  } catch (error) {
    return error as InstanceType<typeof LibraryApiError>;
  }
  throw new Error("expected the call to fail");
}

beforeEach(() => {
  token = "extension-token";
  calls = [];
  getToken.mockClear();
  Object.defineProperty(globalThis.navigator, "onLine", { value: true, configurable: true });
});

afterAll(() => {
  globalThis.fetch = originalFetch;
});

describe("saving a page", () => {
  it("builds the body from the page and the person's edits", () => {
    const draft = { ...draftFromMeta(meta, null), tags: ["python"], note: " Try it. ", folderId: "f1" };
    const input = buildSaveInput(meta, draft, "popup", { entryId: "e1" });
    expect(input).toMatchObject({
      url: "https://github.com/astral-sh/uv",
      canonicalUrl: "https://github.com/astral-sh/uv",
      cover: meta.cover,
      favicon: meta.favicon,
      siteName: "GitHub",
      type: "repo",
      tags: ["python"],
      note: "Try it.",
      folderId: "f1",
      entryId: "e1",
      source: "popup",
    });
    expect(input.title.length).toBeGreaterThan(0);
  });

  it("saves a link under the link's address with no canonical address", () => {
    const input = buildSaveInput(meta, draftFromMeta(meta, null), "context-link", {
      url: "https://example.com/linked",
    });
    expect(input.url).toBe("https://example.com/linked");
    expect(input.canonicalUrl).toBeNull();
  });

  it("cuts texts that are longer than the API takes", () => {
    const long = { ...meta, siteName: "s".repeat(300) };
    const draft = { ...draftFromMeta(long, null), title: "t".repeat(900), description: "d".repeat(3000) };
    const body = buildSaveInput(long, draft, "context-page");
    expect(body.title).toHaveLength(500);
    expect(body.description).toHaveLength(2000);
    expect(body.siteName).toHaveLength(200);
  });

  it("posts the save with the sign-in token and reads a new item", async () => {
    answer(201, { item, created: true });
    const input = buildSaveInput(meta, draftFromMeta(meta, null), "popup");
    const result = await saveLibraryItem(input);
    expect(result).toEqual({ item: item as never, created: true, added: false });
    expect(calls[0]?.url).toBe(`${API}/api/me/library/items`);
    expect(calls[0]?.init.method).toBe("POST");
    expect(JSON.parse(String(calls[0]?.init.body))).toEqual(input);
    expect((calls[0]?.init.headers as Record<string, string>).Authorization).toBe(
      "Bearer extension-token"
    );
  });

  it("reads an existing save as not created", async () => {
    answer(200, { item, created: false });
    const result = await saveLibraryItem(buildSaveInput(meta, draftFromMeta(meta, null), "shortcut"));
    expect(result.created).toBe(false);
  });

  it("tells what joined an earlier save, and what had no room there", async () => {
    const input = buildSaveInput(meta, draftFromMeta(meta, null), "popup");
    answer(200, { item, created: false, added: true, notAdded: [] });
    expect(await saveLibraryItem(input)).toMatchObject({ created: false, added: true });

    answer(200, { item, created: false, added: false, notAdded: ["note"] });
    const full = await failure(() => saveLibraryItem(input));
    expect(full.reason).toBe("no-room");
    expect(describeLibraryError(full)).toMatchObject({ title: "Not all of it was added" });

    answer(200, { item, created: false, added: false, notAdded: ["image"] });
    expect(describeLibraryError(await failure(() => saveLibraryItem(input))).detail).toContain("another picture");
  });

  it("says that an address is too long, and offers no Retry that can never work", async () => {
    answer(400, { error: "Bad request" });
    const url = `https://example.com/?q=${"a".repeat(2048)}`;
    const error = await failure(() => saveLibraryItem(buildSaveInput({ ...meta, url }, draftFromMeta(meta, null), "popup")));
    expect(error.reason).toBe("too-long");
    expect(describeLibraryError(error).detail).toContain("too long");
    expect(canSaveAgain(error)).toBe(false);
    expect(canSaveAgain(new LibraryApiError("network", 0, "x"))).toBe(true);
    expect(calls).toHaveLength(0);
  });

  it("goes on with a save and an undo when the popup closes", async () => {
    answer(201, { item, created: true });
    const input = buildSaveInput(meta, draftFromMeta(meta, null), "popup");
    await saveLibraryItem(input);
    await deleteLibraryItem(item._id);
    expect(calls.map((call) => call.init.keepalive)).toEqual([true, true]);

    // The browser refuses to keep a body over 64 KiB: that one goes the plain way.
    await saveLibraryItem({ ...input, note: "字".repeat(22_000) });
    expect(calls[2]?.init.keepalive).toBeUndefined();
  });

  it("never counts an answer without an item as a save", async () => {
    answer(200, { ok: true });
    const error = await failure(() =>
      saveLibraryItem(buildSaveInput(meta, draftFromMeta(meta, null), "popup"))
    );
    expect(error.reason).toBe("invalid");
  });

  it("sends nothing when signed out or offline", async () => {
    answer(201, { item, created: true });
    token = null;
    expect((await failure(() => lookupLibraryItem(meta.url))).reason).toBe("unauthorized");
    token = "extension-token";
    Object.defineProperty(globalThis.navigator, "onLine", { value: false, configurable: true });
    expect((await failure(() => deleteLibraryItem("x"))).reason).toBe("offline");
    expect(calls).toHaveLength(0);
  });

  it("maps refusals to what the person sees", async () => {
    const cases: [number, string, string][] = [
      [401, "unauthorized", "Sign in again"],
      [403, "unauthorized", "Sign in again"],
      [429, "limit", "Saved is full"],
      [404, "not-found", "Could not save"],
      [500, "server", "Could not save"],
    ];
    for (const [status, reason, title] of cases) {
      answer(status, { error: "Saved holds 10000 pages." });
      const error = await failure(() =>
        saveLibraryItem(buildSaveInput(meta, draftFromMeta(meta, null), "popup"))
      );
      expect(error.reason).toBe(reason as never);
      expect(describeLibraryError(error).title).toBe(title);
    }
    answer(429, { error: "Saved holds 10000 pages." });
    const full = await failure(() => deleteLibraryItem("x"));
    expect(describeLibraryError(full).detail).toContain("Saved holds 10000 pages.");
  });
});

describe("finding, undoing and folders", () => {
  it("looks the page up by its encoded address", async () => {
    answer(200, { item: null });
    expect(await lookupLibraryItem("https://example.com/a?b=c&d")).toBeNull();
    expect(calls[0]?.url).toBe(
      `${API}/api/me/library/lookup?url=${encodeURIComponent("https://example.com/a?b=c&d")}`
    );
    answer(200, { item });
    expect((await lookupLibraryItem(item.url))?._id).toBe(item._id);
  });

  it("undoes a save with DELETE on the item", async () => {
    answer(200, { ok: true });
    await deleteLibraryItem(item._id);
    expect(calls[0]?.url).toBe(`${API}/api/me/library/items/${item._id}`);
    expect(calls[0]?.init.method).toBe("DELETE");
  });

  it("counts an item that is gone already as undone", async () => {
    answer(404, { error: "Not found" });
    await deleteLibraryItem(item._id);
    expect(calls).toHaveLength(1);
  });

  it("says why the saves did not load, without words about saving", () => {
    expect(describeLoadError(new LibraryApiError("offline", 0, "x"))).toContain("offline");
    expect(describeLoadError(new LibraryApiError("server", 500, "x"))).toBe("Your saves could not load. Try again.");
    expect(describeLoadError(new TypeError("Failed to fetch"))).toBe("Your saves could not load. Try again.");
  });

  it("never asks the directory about a local page", async () => {
    answer(200, { items: [] });
    expect(await findDirectoryEntry({ url: "http://localhost:3000/", canonicalUrl: "https://example.com/" })).toBeNull();
    expect(calls).toHaveLength(0);
    await findDirectoryEntry({ url: "https://example.com/a?token=1", canonicalUrl: "http://192.168.1.4/a" });
    const sent = String(calls[0]?.init.body);
    expect(sent).toContain("https://example.com/a");
    expect(sent).not.toContain("token");
    expect(sent).not.toContain("192.168");
  });

  it("reads the folders from /api/me/folders", async () => {
    answer(200, { folders: [{ _id: "f1", name: "Later", itemCount: 2 }, { name: "no id" }] });
    expect(await listFolders()).toEqual([{ _id: "f1", name: "Later", itemCount: 2 }]);
    expect(calls[0]?.url).toBe(`${API}/api/me/folders`);
  });

  it("falls back to the web library's folders when the route is missing", async () => {
    answers([404, { error: "Not found" }], [200, [{ _id: "f2", name: "Old" }]]);
    expect(await listFolders()).toEqual([{ _id: "f2", name: "Old", itemCount: undefined }]);
    expect(calls[1]?.url).toBe(`${API}/api/library/collections`);
  });
});
