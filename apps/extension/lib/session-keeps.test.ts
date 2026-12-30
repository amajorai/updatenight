import { afterAll, beforeEach, describe, expect, it } from "bun:test";
import { dropDraft, getDraft, keepDraft } from "./draft-store";
import { dropPendingSave, getPendingSave, keepPendingSave, type PendingSave } from "./pending-saves";
import {
	dropPendingSignIn,
	getPendingSignIn,
	keepPendingSignIn,
	PENDING_SIGN_IN_KEY,
	readPendingSignIn,
} from "./pending-sign-in";

// What outlives the popup and a stopped background, over a stand-in for the
// browser's session storage.

const world = globalThis as unknown as { browser?: unknown };
const originalBrowser = world.browser;
let kept: Record<string, unknown> = {};
let broken = false;

function check() {
	if (broken) throw new Error("no session storage");
}

const session = {
	get: async (key: string) => {
		check();
		return key in kept ? { [key]: structuredClone(kept[key]) } : {};
	},
	set: async (values: Record<string, unknown>) => {
		check();
		Object.assign(kept, structuredClone(values));
	},
	remove: async (key: string) => {
		check();
		delete kept[key];
	},
};

beforeEach(() => {
	kept = {};
	broken = false;
	world.browser = { storage: { session } };
});

afterAll(() => {
	world.browser = originalBrowser;
});

describe("a sign-in that waits", () => {
	const waiting = { deviceCode: "device-1", expiresAt: Date.now() + 600_000, interval: 5 };

	it("is there again after a restart, and gone when it is done", async () => {
		await keepPendingSignIn(waiting);
		expect(await getPendingSignIn()).toEqual(waiting);
		await dropPendingSignIn("device-1");
		expect(await getPendingSignIn()).toBeNull();
	});

	it("is not dropped by an older code", async () => {
		await keepPendingSignIn(waiting);
		await dropPendingSignIn("device-0");
		expect((await getPendingSignIn())?.deviceCode).toBe("device-1");
	});

	it("does not count when the code ran out or the value is broken", () => {
		expect(readPendingSignIn({ ...waiting, expiresAt: 1000 }, 1000)).toBeNull();
		expect(readPendingSignIn({ ...waiting, deviceCode: "" })).toBeNull();
		expect(readPendingSignIn(undefined)).toBeNull();
		expect(readPendingSignIn({ ...waiting, interval: "x" })?.interval).toBe(5);
		expect(PENDING_SIGN_IN_KEY in kept).toBe(false);
	});
});

describe("a save that did not go through", () => {
	const save = (title: string): PendingSave => ({
		tabId: 7,
		kind: "page",
		input: {
			url: "https://example.com/",
			title,
			description: "",
			cover: null,
			type: "article",
			tags: [],
			note: "",
			folderId: null,
			source: "context-page",
		},
		toast: { type: "UN_SAVE_TOAST", requestId: title, kind: "page", title },
	});

	it("can be tried again until it is dropped", async () => {
		await Promise.all([keepPendingSave("a", save("a")), keepPendingSave("b", save("b"))]);
		expect((await getPendingSave("a"))?.input.title).toBe("a");
		expect((await getPendingSave("b"))?.input.title).toBe("b");
		await dropPendingSave("a");
		expect(await getPendingSave("a")).toBeNull();
	});

	it("keeps the newest 20", async () => {
		for (let i = 0; i < 21; i++) await keepPendingSave(`r-${i}`, save(`r-${i}`));
		expect(await getPendingSave("r-0")).toBeNull();
		expect(await getPendingSave("r-1")).not.toBeNull();
		expect(await getPendingSave("r-20")).not.toBeNull();
	});

	it("does not stop a save when the storage fails", async () => {
		broken = true;
		await keepPendingSave("a", save("a"));
		expect(await getPendingSave("a")).toBeNull();
	});
});

describe("typed words", () => {
	const start = { name: "", note: "" };

	it("come back on the same page only", async () => {
		await keepDraft("suggest", "https://a.example/", { note: "Good for books" });
		expect(await getDraft("suggest", "https://a.example/", start)).toEqual({ name: "", note: "Good for books" });
		expect(await getDraft("suggest", "https://b.example/", start)).toBeNull();
		expect(await getDraft("save", "https://a.example/", start)).toBeNull();
		await dropDraft("suggest", "https://a.example/");
		expect(await getDraft("suggest", "https://a.example/", start)).toBeNull();
	});

	it("of one page stay when another page is typed on, saved or both", async () => {
		await keepDraft("save", "https://a.example/", { note: "For page A" });
		await keepDraft("save", "https://b.example/", { note: "For" });
		void keepDraft("save", "https://b.example/", { note: "For page B" });
		expect(await getDraft("save", "https://b.example/", start)).toEqual({ name: "", note: "For page B" });
		await dropDraft("save", "https://b.example/");
		expect(await getDraft("save", "https://b.example/", start)).toBeNull();
		expect(await getDraft("save", "https://a.example/", start)).toEqual({ name: "", note: "For page A" });
	});

	it("of the last 20 pages are kept", async () => {
		for (let i = 0; i < 21; i++) await keepDraft("save", `https://a.example/${i}`, { note: "x" });
		expect(await getDraft("save", "https://a.example/0", start)).toBeNull();
		expect(await getDraft("save", "https://a.example/1", start)).not.toBeNull();
	});

	it("never break the form when the storage fails", async () => {
		broken = true;
		await keepDraft("save", "https://a.example/", start);
		expect(await getDraft("save", "https://a.example/", start)).toBeNull();
		await dropDraft("save", "https://a.example/");
	});
});
