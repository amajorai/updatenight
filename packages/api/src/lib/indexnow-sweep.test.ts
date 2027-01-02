import { expect, it } from "bun:test";
import type { ItemKind, StoredItem } from "./event-webhooks/events.ts";
import type { ScanState } from "./event-webhooks/scan.ts";
import { INDEXNOW_MAX_URLS, type PingResult } from "./indexnow.ts";
import {
	INDEXNOW_FIRST_TICK_MS,
	INDEXNOW_TICK_MS,
	startIndexNow,
	startIndexNowInServer,
} from "./indexnow-scheduler.ts";
import { type SweepDeps, sweepIndexNow } from "./indexnow-sweep.ts";

const NOW = new Date("2027-01-02T12:00:00Z");
const minutes = (count: number) => new Date(NOW.getTime() + count * 60_000);

const item = (id: string, fields: Partial<StoredItem> = {}): StoredItem => ({
	_id: id,
	createdAt: minutes(-30),
	status: "published",
	updatedAt: minutes(-30),
	...fields,
});

function sweep(
	items: Partial<Record<ItemKind, StoredItem[]>>,
	{
		answer = { sent: 1, status: 200 } as PingResult,
		pageUrls = (kind: string, ids: string[]) =>
			Promise.resolve(ids.map((id) => `https://site.test/${kind}/${id}`)),
		state = {
			cursor: minutes(-60),
			waiting: { entry: [], news: [] },
		} as ScanState | null,
	} = {}
) {
	const sent: string[][] = [];
	const saved: ScanState[] = [];
	const store: SweepDeps["store"] = {
		createdSince: (kind, since) =>
			Promise.resolve(
				(items[kind] ?? []).filter((row) => (row.createdAt ?? NOW) >= since)
			),
		draftIds: () => Promise.resolve([]),
		itemsById: (kind, ids) =>
			Promise.resolve(
				(items[kind] ?? []).filter((row) => ids.includes(String(row._id)))
			),
		publishedEntriesSince: (since) =>
			Promise.resolve(
				(items.entry ?? []).filter(
					(row) =>
						row.status === "published" &&
						(row.publishedAt ?? minutes(-1e6)) >= since
				)
			),
		readState: () => Promise.resolve(state),
		saveState: (next) => {
			saved.push(next);
			return Promise.resolve();
		},
	};
	const run = () =>
		sweepIndexNow({
			now: () => NOW,
			pageUrls,
			ping: (urls) => {
				sent.push(urls);
				return Promise.resolve(answer);
			},
			store,
		});
	return { run, saved, sent };
}

it("sends what was published since the last run, each address once", async () => {
	const { run, saved, sent } = sweep({
		entry: [
			// Found twice: made and published since the last run.
			item("new-tool", { publishedAt: minutes(-20) }),
			item("old-draft", {
				createdAt: minutes(-9000),
				publishedAt: minutes(-10),
			}),
			item("old", { createdAt: minutes(-9000), publishedAt: minutes(-8000) }),
			item("draft", { status: "draft" }),
		],
		news: [item("story")],
	});
	expect(await run()).toBe(3);
	expect(sent).toHaveLength(1);
	expect(sent[0]?.toSorted()).toEqual([
		"https://site.test/entry/new-tool",
		"https://site.test/entry/old-draft",
		"https://site.test/news/story",
	]);
	expect(saved[0]?.cursor).toEqual(NOW);
	expect(saved[0]?.waiting.entry).toEqual(["draft"]);
});

it("sends nothing on the first run or when nothing is new", async () => {
	const first = sweep({ news: [item("story")] }, { state: null });
	expect(await first.run()).toBe(0);
	const quiet = sweep({ news: [item("old", { createdAt: minutes(-900) })] });
	expect(await quiet.run()).toBe(0);
	expect([...first.sent, ...quiet.sent]).toEqual([]);
	expect(first.saved).toHaveLength(1);
	expect(quiet.saved).toHaveLength(1);
});

it("keeps its place when IndexNow does not take the addresses", async () => {
	for (const answer of [
		{ sent: 1, status: 429 },
		{ skipped: "error" },
	] satisfies PingResult[]) {
		const { run, saved } = sweep({ news: [item("story")] }, { answer });
		await expect(run()).rejects.toThrow();
		expect(saved).toEqual([]);
	}
});

it("splits a big import into requests IndexNow takes", async () => {
	const { run, sent } = sweep(
		{ news: [item("story")] },
		{
			pageUrls: () =>
				Promise.resolve(
					Array.from(
						{ length: INDEXNOW_MAX_URLS + 1 },
						(_, index) => `https://site.test/news/${index}`
					)
				),
		}
	);
	await run();
	expect(sent.map((urls) => urls.length)).toEqual([INDEXNOW_MAX_URLS, 1]);
});

it("runs every hour, also after a run that failed", async () => {
	const timers: { ms: number; work: () => void }[] = [];
	const lines: string[] = [];
	const answers = [
		() => Promise.reject(new Error("answered 429")),
		() => Promise.resolve(0),
		() => Promise.resolve(4),
	];
	const { tick } = startIndexNow({
		log: (line) => lines.push(line),
		run: () => answers.shift()?.() ?? Promise.resolve(0),
		setTimer: (work, ms) => timers.push({ ms, work }),
	});
	timers[0]?.work();
	await new Promise((resolve) => setTimeout(resolve, 0));
	expect(timers.map(({ ms }) => ms)).toEqual([
		INDEXNOW_FIRST_TICK_MS,
		INDEXNOW_TICK_MS,
	]);
	await tick();
	await tick();
	expect(lines).toEqual([
		"failed, again in an hour: answered 429",
		"4 new pages sent",
	]);
});

it("does not start while IndexNow is off or its key is missing", async () => {
	expect(await startIndexNowInServer({})).toBe(false);
	expect(await startIndexNowInServer({ INDEXNOW_ENABLED: "true" })).toBe(false);
});
