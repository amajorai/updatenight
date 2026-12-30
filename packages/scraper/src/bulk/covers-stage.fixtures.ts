/** Entries, pictures and cover services of the cover stage tests. */
import type { SourceContent } from "./content.ts";
import type { CaptureResult, CoverBrowser } from "./cover-browser.ts";
import type { CoverServices } from "./covers.ts";
import { imageSize } from "./covers-rules.ts";
import { type Doc, FIXED_NOW, type fakeDeps } from "./fake-store.ts";
import type { FetchedImage } from "./guarded-fetch.ts";

export const VERSION = FIXED_NOW.getTime().toString(36);
export const OLD_CARD = "https://opengraph.githubassets.com/1/acme/old";

export function pngImage(
	url: string,
	width: number,
	height: number
): FetchedImage {
	const bytes = new Uint8Array(40);
	bytes.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13]);
	bytes.set([0x49, 0x48, 0x44, 0x52], 12);
	const view = new DataView(bytes.buffer);
	view.setUint32(16, width);
	view.setUint32(20, height);
	const size = imageSize(bytes);
	if (!size) {
		throw new Error("bad fixture");
	}
	return { bytes, contentType: "image/png", size, url };
}

export function repoContent(
	fullName: string,
	homepage?: string,
	readme = ""
): SourceContent {
	const htmlUrl = `https://github.com/${fullName}`;
	return {
		state: "ok",
		text: "",
		meta: {},
		url: htmlUrl,
		readme,
		github: {
			fullName,
			htmlUrl,
			archived: false,
			topics: [],
			...(homepage ? { homepage } : {}),
		},
	};
}

interface ServiceOptions {
	/** false: no screenshot browser on this machine. */
	browser?: boolean;
	images?: Record<string, FetchedImage>;
	repos?: Record<string, SourceContent>;
	shots?: Record<string, CaptureResult>;
	upload?: CoverServices["upload"];
}

/** Cover services with every network call answered from fixtures. */
export function coverServices(options: ServiceOptions = {}) {
	const calls = { browser: 0, closes: 0 };
	const captured: string[] = [];
	const uploads: string[] = [];
	const browser: CoverBrowser = {
		capture: (url) => {
			captured.push(url);
			return Promise.resolve(
				options.shots?.[url] ?? {
					ok: true,
					jpeg: new Uint8Array([1, 2, 3]),
					finalUrl: url,
				}
			);
		},
		close: () => Promise.resolve(),
	};
	const services: CoverServices = {
		browser: () => {
			calls.browser++;
			return Promise.resolve(options.browser === false ? null : browser);
		},
		checkUrl: () => Promise.resolve(true),
		close: () => {
			calls.closes++;
			return Promise.resolve();
		},
		fetchContent: (url) => {
			const repo = options.repos?.[url];
			return repo
				? Promise.resolve(repo)
				: Promise.reject(new Error(`no repo fixture for ${url}`));
		},
		fetchHtml: (url) => Promise.resolve({ html: "", url }),
		fetchImage: (url) => {
			const found = options.images?.[url];
			return found
				? Promise.resolve(found)
				: Promise.reject(new Error(`no image fixture for ${url}`));
		},
		now: () => FIXED_NOW,
		sleep: () => Promise.resolve(),
		upload:
			options.upload ??
			((_bytes, key) => {
				uploads.push(key);
				return Promise.resolve(`https://r2.test/${key}`);
			}),
	};
	return { services, calls, captured, uploads };
}

export function entry(slug: string, created: string, fields: Doc = {}): Doc {
	return {
		kind: "tool",
		slug,
		status: "published",
		createdAt: new Date(created),
		updatedAt: new Date(created),
		...fields,
	};
}

/** The Entry updates with the options they were sent with. */
export function recordEntryWrites(fake: ReturnType<typeof fakeDeps>) {
	const writes: Array<{ filter: Doc; options: unknown; set: Doc }> = [];
	const updateOne = fake.Entry.updateOne.bind(fake.Entry);
	fake.Entry.updateOne = (filter, update, options) => {
		writes.push({ filter, set: update.$set ?? {}, options });
		return updateOne(filter, update, options);
	};
	return writes;
}

export function dryRunSlugs(lines: readonly string[]): string[] {
	return lines
		.filter((line) => line.startsWith("covers (dry run): "))
		.map((line) => line.split(" ")[3] ?? "");
}
