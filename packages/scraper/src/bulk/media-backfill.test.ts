import { describe, expect, it } from "bun:test";
import { rowsModel } from "../testing/pipeline-deps.ts";
import {
	ENTRIES_TO_READ,
	type MediaBackfillDeps,
	NEWS_TO_READ,
	runMediaBackfill,
	storyBackfillUpdate,
} from "./media-backfill.ts";
import { picture } from "./news-image.fixtures.ts";
import type { NewsMediaResult } from "./news-media.ts";

const NOW = new Date("2026-12-01T00:00:00Z");
const looked = { $set: { mediaCheckedAt: NOW } };
const image = (url: string) => ({ kind: "image" as const, url });

const HTML = `<meta property="og:image" content="https://acme.dev/images/launch.png">
	<article>
		<video src="https://acme.dev/demo.mp4"></video>
		<img src="https://acme.dev/a.png" width="900">
	</article>`;

/** A model with `waiting` rows to read, that also counts them. */
function table(rows: Record<string, unknown>[]) {
	const { filters, model, query, updates } = rowsModel(rows);
	return {
		filters,
		model: {
			...model,
			countDocuments: (filter: Record<string, unknown>) => {
				filters.push(filter);
				return Promise.resolve(rows.length);
			},
		},
		query,
		updates,
	};
}

function setup({ broken = false } = {}) {
	const News = table([
		{ _id: "n1", sourceUrl: "https://acme.dev/blog/launch" },
	]);
	const Entry = table([
		{ _id: "e1", homepageUrl: "https://acme.dev/", kind: "tool" },
	]);
	const uploads: string[] = [];
	const lines: string[] = [];
	let loads = 0;
	let shade = 0;
	const deps: MediaBackfillDeps = {
		Entry: Entry.model,
		News: News.model,
		loadSources: () => {
			loads++;
			return Promise.resolve({
				countOrigin: () => Promise.resolve(0),
				fetchBytes: (async () => {
					shade++;
					return { bytes: await picture(1000 + shade, 600) };
				}) as never,
				fetchContent: () => Promise.reject(new Error("no repository here")),
				fetchHtml: (url: string) => Promise.resolve({ html: HTML, url }),
				markSiteDefault: () => Promise.reject(new Error("not in a backfill")),
				upload: (_bytes: Uint8Array, key: string) => {
					if (broken) {
						return Promise.reject(new Error("storage down"));
					}
					uploads.push(key);
					return Promise.resolve(`https://images.example.com/${key}`);
				},
			});
		},
		log: (line) => lines.push(line),
		now: () => NOW,
	};
	return { deps, Entry, lines, loads: () => loads, News, uploads };
}

describe("runMediaBackfill", () => {
	it("only counts in a dry run", async () => {
		const run = setup();
		const result = await runMediaBackfill({ dryRun: true }, run.deps);
		expect(result).toEqual({
			entries: { changed: 0, errors: 0, toRead: 1 },
			errors: 0,
			news: { changed: 0, errors: 0, toRead: 1 },
		});
		expect(run.News.filters).toEqual([NEWS_TO_READ]);
		expect(run.Entry.filters).toEqual([ENTRIES_TO_READ]);
		expect(run.loads()).toBe(0);
		expect(run.uploads).toEqual([]);
		expect([...run.News.updates, ...run.Entry.updates]).toEqual([]);
	});

	it("adds the missing media, with copies under names of their own", async () => {
		const run = setup();
		const result = await runMediaBackfill({ limit: 5 }, run.deps);
		expect(result.errors).toBe(0);
		expect(result.news.changed).toBe(1);
		expect(result.entries.changed).toBe(1);
		expect(run.News.query.limit).toBe(5);
		const [story] = run.News.updates;
		expect(story?.update.$set).toMatchObject({ mediaCheckedAt: NOW });
		expect((story?.update.$set as { media: unknown[] }).media).toHaveLength(3);
		expect(run.uploads.length).toBeGreaterThan(0);
		for (const key of run.uploads) {
			expect(
				key.startsWith("news/all/n1") || key.startsWith("entries/e1")
			).toBe(true);
		}
	});

	it("counts a failure and leaves the row to be read again", async () => {
		const run = setup({ broken: true });
		const result = await runMediaBackfill({}, run.deps);
		expect(result.errors).toBe(2);
		expect([...run.News.updates, ...run.Entry.updates]).toEqual([]);
		expect(run.lines.some((line) => line.includes("n1 failed"))).toBe(true);
	});
});

describe("storyBackfillUpdate", () => {
	const base = { _id: "n1", sourceUrl: "https://acme.dev/blog/launch" };
	const stored = (
		media: NonNullable<NewsMediaResult["media"]>
	): NewsMediaResult => ({
		image: media[0]?.url ?? "",
		kind: "stored",
		media,
		origin: "https://acme.dev/images/launch.png",
		size: { height: 630, width: 1200 },
		source: "og",
	});
	const two = [
		image("https://i.example.com/1"),
		image("https://i.example.com/2"),
	];

	it("keeps the picture of a story, in front when the page does not have it", () => {
		const { changed, update } = storyBackfillUpdate(
			{ ...base, image: "https://i.example.com/chosen" },
			stored(two),
			NOW
		);
		expect(changed).toBe(true);
		expect(update).toEqual({
			$set: {
				media: [image("https://i.example.com/chosen"), ...two],
				mediaCheckedAt: NOW,
			},
		});
	});

	it("does not repeat the picture when it came from the same address", () => {
		const { update } = storyBackfillUpdate(
			{
				...base,
				image: "https://i.example.com/old",
				imageOrigin: "https://acme.dev/images/launch.png",
			},
			stored(two),
			NOW
		);
		expect(update).toEqual({ $set: { media: two, mediaCheckedAt: NOW } });
	});

	it("takes nothing away when a look finds less or nothing", () => {
		const story = {
			...base,
			image: "https://i.example.com/1",
			imageOrigin: "https://acme.dev/images/launch.png",
			media: [...two, image("https://i.example.com/3")],
		};
		for (const result of [
			stored(two),
			{ kind: "skip", reason: "fetch-failed" } as NewsMediaResult,
		]) {
			expect(storyBackfillUpdate(story, result, NOW)).toEqual({
				changed: false,
				update: looked,
			});
		}
	});
});
