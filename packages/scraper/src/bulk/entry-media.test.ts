import { describe, expect, it } from "bun:test";
import { fakePipelineDeps, rowsModel } from "../testing/pipeline-deps.ts";
import type { SourceContent } from "./content.ts";
import {
	attachEntryMedia,
	type EntryMediaDeps,
	findEntryMedia,
	saveEntryMedia,
} from "./entry-media.ts";
import { picture } from "./news-image.fixtures.ts";
import type { NewsImageDeps } from "./news-image.ts";

const NOW = new Date("2026-12-01T00:00:00Z");
const ENTRY = {
	_id: "e1",
	homepageUrl: "https://acme.dev/",
	kind: "tool",
	repoUrl: "https://github.com/acme/tool",
};
const HOME = `<meta property="og:image" content="https://acme.dev/og.png">
	<video src="https://acme.dev/hero.mp4"></video>`;

function repository(readme: string): SourceContent {
	return {
		github: {
			archived: false,
			fullName: "acme/tool",
			htmlUrl: "https://github.com/acme/tool",
			topics: [],
		},
		meta: {} as SourceContent["meta"],
		readme,
		state: "ok",
		text: "",
		url: "https://github.com/acme/tool",
	};
}

function sources(overrides: Partial<EntryMediaDeps> = {}) {
	const uploads: string[] = [];
	let shade = 0;
	const deps: EntryMediaDeps = {
		// Every picture is another one: the size makes the bytes differ.
		fetchBytes: (async () => {
			shade++;
			return { bytes: await picture(1000 + shade, 600) };
		}) as unknown as EntryMediaDeps["fetchBytes"],
		fetchContent: () =>
			Promise.resolve(
				repository("![Shot](docs/shot.png)\n\n![Two](docs/two.png)")
			),
		fetchHtml: (url) => Promise.resolve({ html: HOME, url }),
		upload: (_bytes, key) => {
			uploads.push(key);
			return Promise.resolve(`https://images.example.com/${key}`);
		},
		...overrides,
	};
	return { deps, uploads };
}

describe("findEntryMedia", () => {
	it("keeps the video of the website and the pictures of site and README", async () => {
		const { deps, uploads } = sources();
		const media = await findEntryMedia(ENTRY, deps);
		expect(media.map((piece) => piece.kind)).toEqual([
			"video",
			"image",
			"image",
			"image",
		]);
		expect(media[0]?.url).toBe("https://acme.dev/hero.mp4");
		expect(uploads).toEqual([
			"entries/e1-1.png",
			"entries/e1-2.png",
			"entries/e1-3.png",
		]);
	});

	it("reads the README when the website is down", async () => {
		const { deps } = sources({
			fetchHtml: () => Promise.reject(new Error("HTTP 503")),
		});
		expect(await findEntryMedia(ENTRY, deps)).toHaveLength(2);
	});

	it("stops at a GitHub limit, so the entry is read again later", async () => {
		const { deps, uploads } = sources({
			fetchContent: () =>
				Promise.resolve({ ...repository(""), retryLater: true }),
		});
		await expect(findEntryMedia(ENTRY, deps)).rejects.toThrow(
			"GitHub cannot be read now"
		);
		expect(uploads).toEqual([]);
	});
});

describe("saveEntryMedia", () => {
	const one = [{ kind: "image" as const, url: "https://images.example.com/1" }];

	it("keeps the list of an entry when a new look finds less", async () => {
		const Entry = rowsModel([]);
		const entry = { ...ENTRY, media: [...one, ...one] };
		expect(await saveEntryMedia(Entry.model, entry, one, NOW)).toBe(false);
		expect(Entry.updates[0]?.update).toEqual({
			$set: { mediaCheckedAt: NOW },
		});
	});

	it("saves a first list", async () => {
		const Entry = rowsModel([]);
		expect(await saveEntryMedia(Entry.model, ENTRY, one, NOW)).toBe(true);
		expect(Entry.updates[0]).toEqual({
			filter: { _id: "e1" },
			update: { $set: { media: one, mediaCheckedAt: NOW } },
		});
	});
});

describe("attachEntryMedia", () => {
	function pipeline(row: object, upload?: NewsImageDeps["upload"]) {
		const { deps: read } = sources(upload ? { upload } : {});
		const Entry = rowsModel([]);
		const model = {
			...Entry.model,
			findById: () => ({
				select: () => ({ lean: () => Promise.resolve(row) }),
			}),
		};
		const { deps, lines } = fakePipelineDeps({
			fetchContent: read.fetchContent,
			models: { Entry: model },
			newsImages: {
				countOrigin: () => Promise.resolve(0),
				fetchBytes: read.fetchBytes,
				fetchHtml: read.fetchHtml,
				markSiteDefault: () => Promise.resolve(),
				upload: read.upload,
			},
		});
		return { deps, lines, updates: Entry.updates };
	}

	it("saves the media of a new entry", async () => {
		const { deps, updates } = pipeline(ENTRY);
		await attachEntryMedia(deps, "e1");
		expect(updates).toHaveLength(1);
	});

	it("leaves a component and an entry that was read alone", async () => {
		for (const row of [
			{ ...ENTRY, kind: "component" },
			{ ...ENTRY, mediaCheckedAt: NOW },
		]) {
			const { deps, updates } = pipeline(row);
			await attachEntryMedia(deps, "e1");
			expect(updates).toEqual([]);
		}
	});

	it("logs a storage failure and never blocks the entry", async () => {
		const { deps, lines, updates } = pipeline(ENTRY, () =>
			Promise.reject(new Error("storage down"))
		);
		await attachEntryMedia(deps, "e1");
		expect(updates).toEqual([]);
		expect(lines[0]).toContain("no media for e1");
	});
});
