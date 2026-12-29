import { describe, expect, it } from "bun:test";
import type { AdvisoryPage, FeedAdvisory } from "./github-advisories.ts";
import {
	BEHIND_MS,
	CAUGHT_UP_MS,
	FIRST_LOOK_MS,
	runSecurityFeed,
	type SecurityFeedDeps,
} from "./job.ts";
import type { ExploitedAnswer } from "./known-exploited.ts";
import type { ExploitedList, SecurityFeedStore } from "./store.ts";

const NOW = Date.parse("2026-12-30T12:00:00Z");
const NEXT = "https://api.github.com/advisories?after=x";

function advisory(ghsaId: string, updatedAt: string): FeedAdvisory {
	return {
		cveId: null,
		ghsaId,
		packages: [],
		publishedAt: new Date(updatedAt),
		references: [],
		score: null,
		severity: "high",
		sourceRepo: null,
		summary: "",
		title: ghsaId,
		updatedAt: new Date(updatedAt),
		withdrawnAt: null,
	};
}

function page(
	advisories: FeedAdvisory[],
	next: string | null = null
): AdvisoryPage {
	return { advisories, next, ok: true, skipped: 0 };
}

function memory(cursor: Date | null = null) {
	const state = {
		calls: [] as string[],
		cursor,
		ends: [] as { nextAt: Date; outcome: string }[],
		exploited: { etag: null, ids: [] } as ExploitedList,
		held: false,
		marked: [] as string[],
		rows: new Map<string, FeedAdvisory>(),
	};
	const store: SecurityFeedStore = {
		claim: () => {
			if (state.held) {
				return Promise.resolve(null);
			}
			state.held = true;
			return Promise.resolve({ cursor: state.cursor, id: "lease" });
		},
		exploitedList: () => Promise.resolve(state.exploited),
		markExploited: (ids) => {
			state.marked = [...ids];
			return Promise.resolve();
		},
		matchEntries: () => {
			state.calls.push("match");
			return Promise.resolve();
		},
		release: (_, end) => {
			state.held = false;
			state.ends.push(end);
			return Promise.resolve();
		},
		saveAdvisories: (advisories) => {
			state.calls.push("save");
			for (const row of advisories) {
				state.rows.set(row.ghsaId, row);
			}
			return Promise.resolve();
		},
		saveCursor: (_, next) => {
			state.calls.push("cursor");
			state.cursor = next;
			return Promise.resolve(true);
		},
		saveExploitedList: (_, list) => {
			state.exploited = { etag: list.etag, ids: list.ids };
			return Promise.resolve();
		},
	};
	return { state, store };
}

function deps(
	store: SecurityFeedStore,
	pages: AdvisoryPage[],
	change: Partial<SecurityFeedDeps> = {}
) {
	const urls: string[] = [];
	const lines: string[] = [];
	const all: SecurityFeedDeps = {
		exploited: () => Promise.resolve<ExploitedAnswer>({ status: "unchanged" }),
		log: (line) => lines.push(line),
		maxPages: 3,
		now: () => NOW,
		page: (url) => {
			urls.push(url);
			return Promise.resolve(pages.shift() ?? page([]));
		},
		store,
		...change,
	};
	return { all, lines, urls };
}

describe("a run of the security feed", () => {
	it("looks back 30 days at first and stores every page", async () => {
		const { state, store } = memory();
		const { all, urls } = deps(store, [
			page([advisory("a", "2026-12-10T00:00:00Z")], NEXT),
			page([advisory("b", "2026-12-20T00:00:00Z")]),
		]);
		expect(await runSecurityFeed(all)).toEqual({
			outcome: "caught-up",
			stored: 2,
		});
		const since = new Date(NOW - FIRST_LOOK_MS).toISOString().slice(0, 10);
		expect(new URL(urls[0] ?? "").searchParams.get("updated")).toStartWith(
			`>=${since}`
		);
		expect(urls[1]).toBe(NEXT);
		expect([...state.rows.keys()]).toEqual(["a", "b"]);
		expect(state.cursor?.toISOString()).toBe("2026-12-20T00:00:00.000Z");
		// A page is stored before the cursor moves past it.
		expect(state.calls).toEqual(["save", "cursor", "save", "cursor", "match"]);
		expect(state.ends).toEqual([
			{ nextAt: new Date(NOW + CAUGHT_UP_MS), outcome: "caught-up" },
		]);
	});

	it("comes back sooner when there is more to read", async () => {
		const { state, store } = memory();
		const { all, urls } = deps(
			store,
			[page([advisory("a", "2026-12-10T00:00:00Z")], NEXT)],
			{ maxPages: 1 }
		);
		expect((await runSecurityFeed(all)).outcome).toBe("behind");
		expect(urls).toHaveLength(1);
		expect(state.ends[0]?.nextAt).toEqual(new Date(NOW + BEHIND_MS));
	});

	it("does not read the same pages for ever", async () => {
		const at = "2026-12-10T00:00:00Z";
		const { state, store } = memory(new Date(at));
		const { all } = deps(store, [page([advisory("a", at)], NEXT)], {
			maxPages: 1,
		});
		await runSecurityFeed(all);
		expect(state.cursor?.toISOString()).toBe("2026-12-10T00:00:01.000Z");
	});

	it("keeps what it has and waits as long as GitHub asks", async () => {
		const { state, store } = memory();
		const retryAt = new Date(NOW + 2 * BEHIND_MS);
		const { all, lines } = deps(store, [
			page([advisory("a", "2026-12-10T00:00:00Z")], NEXT),
			{ ok: false, reason: "GitHub answered 403", retryAt },
		]);
		expect(await runSecurityFeed(all)).toEqual({
			outcome: "failed",
			stored: 1,
		});
		expect(state.cursor?.toISOString()).toBe("2026-12-10T00:00:00.000Z");
		expect(state.ends).toEqual([{ nextAt: retryAt, outcome: "failed" }]);
		expect(lines).toEqual(["GitHub answered 403"]);
	});

	it("does nothing while another server has the run", async () => {
		const { state, store } = memory();
		state.held = true;
		const { all, urls } = deps(store, []);
		expect((await runSecurityFeed(all)).outcome).toBe("waiting");
		expect(urls).toEqual([]);
		expect(state.ends).toEqual([]);
	});

	it("gives the run back after an error", async () => {
		const { state, store } = memory();
		const { all } = deps(store, [], {
			exploited: () => Promise.reject(new Error("database away")),
		});
		await expect(runSecurityFeed(all)).rejects.toThrow("database away");
		expect(state.held).toBe(false);
		expect(state.ends[0]?.outcome).toBe("failed");
	});
});

describe("the mark for real attacks", () => {
	it("follows a new list and keeps it for later", async () => {
		const { state, store } = memory();
		const { all } = deps(store, [], {
			exploited: () =>
				Promise.resolve<ExploitedAnswer>({
					etag: '"1"',
					ids: ["CVE-2026-1000"],
					status: "changed",
				}),
		});
		await runSecurityFeed(all);
		expect(state.exploited).toEqual({ etag: '"1"', ids: ["CVE-2026-1000"] });
		expect(state.marked).toEqual(["CVE-2026-1000"]);
	});

	it("uses the kept list when the source has nothing new or fails", async () => {
		const { state, store } = memory();
		state.exploited = { etag: '"1"', ids: ["CVE-2026-1000"] };
		const { all, lines } = deps(store, [], {
			exploited: () =>
				Promise.resolve<ExploitedAnswer>({
					reason: "CISA answered 503",
					status: "failed",
				}),
		});
		await runSecurityFeed(all);
		expect(state.marked).toEqual(["CVE-2026-1000"]);
		expect(lines).toEqual(["CISA answered 503"]);
	});
});
