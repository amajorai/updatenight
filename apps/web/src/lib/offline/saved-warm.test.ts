import { describe, expect, test } from "bun:test";
import {
	planSavedWarm,
	SAVED_WARM_INTERVAL_MS,
	SAVED_WARM_LIMIT,
	savedEntryPath,
	shouldWarmSaved,
} from "./saved-warm";

const ORIGIN = "https://app.updatenight.com";
const API = "https://api.updatenight.com";
const NOW = 1_800_000_000_000;

describe("saved entry paths", () => {
	test("one path per kind", () => {
		expect(savedEntryPath({ kind: "tool", slug: "cursor" })).toBe(
			"/tools/cursor"
		);
		expect(savedEntryPath({ kind: "skill", slug: "pdf" })).toBe("/skills/pdf");
		expect(savedEntryPath({ kind: "mcp", slug: "github" })).toBe("/mcp/github");
		expect(
			savedEntryPath({ kind: "component-library", slug: "shadcn-ui" })
		).toBe("/libraries/shadcn-ui");
		expect(
			savedEntryPath({
				componentLibrarySlug: "shadcn-ui",
				componentSlug: "accordion",
				kind: "component",
				slug: "shadcn-ui-accordion",
			})
		).toBe("/libraries/shadcn-ui/accordion");
	});

	test("no path for an entry that is gone or not complete", () => {
		expect(savedEntryPath(null)).toBeNull();
		expect(savedEntryPath({ kind: "tool" })).toBeNull();
		expect(savedEntryPath({ kind: "news", slug: "x" })).toBeNull();
		expect(savedEntryPath({ kind: "component", slug: "x" })).toBeNull();
	});

	test("a slug can not leave its section", () => {
		expect(savedEntryPath({ kind: "tool", slug: "../admin" })).toBe(
			"/tools/..%2Fadmin"
		);
	});
});

describe("saved warm-up plan", () => {
	test("the Saved page, the two lists and the entry pages", () => {
		const items = planSavedWarm({
			apiOrigin: API,
			entries: [
				{ kind: "tool", slug: "cursor" },
				null,
				{ kind: "tool", slug: "cursor" },
				{ kind: "mcp", slug: "github" },
			],
			origin: ORIGIN,
		});
		expect(items).toEqual([
			{ kind: "page", url: `${ORIGIN}/library` },
			{ kind: "data", url: `${API}/api/library` },
			{ kind: "data", url: `${API}/api/library/collections` },
			{ kind: "saved", url: `${ORIGIN}/tools/cursor` },
			{ kind: "saved", url: `${ORIGIN}/mcp/github` },
		]);
	});

	test("at most 200 entry pages", () => {
		const entries = Array.from({ length: 260 }, (_, index) => ({
			kind: "tool",
			slug: `tool-${index}`,
		}));
		const items = planSavedWarm({ apiOrigin: null, entries, origin: ORIGIN });
		const saved = items.filter((item) => item.kind === "saved");
		expect(saved).toHaveLength(SAVED_WARM_LIMIT);
		expect(saved[0]?.url).toBe(`${ORIGIN}/tools/tool-0`);
		expect(items.filter((item) => item.kind === "data")).toEqual([]);
	});
});

describe("when the warm-up runs", () => {
	const base = { lastAt: null, now: NOW, online: true, saveData: false };

	test("the first time", () => {
		expect(shouldWarmSaved(base)).toBe(true);
	});

	test("not without a connection and not on data saver, also after a save", () => {
		expect(shouldWarmSaved({ ...base, online: false })).toBe(false);
		expect(shouldWarmSaved({ ...base, saveData: true })).toBe(false);
		expect(shouldWarmSaved({ ...base, force: true, saveData: true })).toBe(
			false
		);
	});

	test("at most once per 6 hours", () => {
		expect(shouldWarmSaved({ ...base, lastAt: NOW - 60_000 })).toBe(false);
		expect(
			shouldWarmSaved({ ...base, lastAt: NOW - SAVED_WARM_INTERVAL_MS + 1 })
		).toBe(false);
		expect(
			shouldWarmSaved({ ...base, lastAt: NOW - SAVED_WARM_INTERVAL_MS })
		).toBe(true);
	});

	test("after a save it runs at once", () => {
		expect(
			shouldWarmSaved({ ...base, force: true, lastAt: NOW - 60_000 })
		).toBe(true);
	});

	test("a clock set back does not block it", () => {
		expect(shouldWarmSaved({ ...base, lastAt: NOW + 86_400_000 })).toBe(true);
	});
});
