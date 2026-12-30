import { describe, expect, test } from "bun:test";
import type { SourceContent } from "../bulk/content.ts";
import type { CoverBrowser } from "../bulk/cover-browser.ts";
import { image, repoContent } from "../bulk/covers.fixtures.ts";
import type { CoverServices } from "../bulk/covers.ts";
import { type Doc, FakeCollection, FIXED_NOW } from "../bulk/fake-store.ts";
import { undoPictures } from "./picture-changes.ts";
import { replaceCards } from "./replace-cards.ts";

const CARD = "https://opengraph.githubassets.com/1/acme/tool";
const REPO = "https://github.com/acme/tool";
const SITE = "https://acme.example.com/";
const VERSION = FIXED_NOW.getTime().toString(36);

interface World {
	browser?: "blank" | "missing";
	repo?: SourceContent;
	/** The picture the website names. */
	shared?: string;
	sizes?: Record<string, [number, number]>;
	upload?: () => void;
}

function services(world: World = {}) {
	const asked: string[] = [];
	const uploads: string[] = [];
	const state = { closed: 0 };
	const browser: CoverBrowser = {
		capture: (url) =>
			Promise.resolve(
				world.browser === "blank"
					? { ok: false, reason: "blank" }
					: { finalUrl: url, jpeg: new Uint8Array([1]), ok: true }
			),
		close: () => Promise.resolve(),
	};
	const covers: CoverServices = {
		browser: () =>
			Promise.resolve(world.browser === "missing" ? null : browser),
		checkUrl: () => Promise.resolve(true),
		close: () => {
			state.closed++;
			return Promise.resolve();
		},
		fetchContent: (url) => {
			asked.push(url);
			return Promise.resolve(world.repo ?? repoContent(undefined));
		},
		fetchHtml: (url) =>
			Promise.resolve({
				html: world.shared
					? `<meta property="og:image" content="${world.shared}">`
					: "",
				url,
			}),
		fetchImage: (url) => {
			const size = world.sizes?.[url];
			return size
				? Promise.resolve(image(url, ...size))
				: Promise.reject(new Error(`no picture at ${url}`));
		},
		now: () => FIXED_NOW,
		sleep: () => Promise.resolve(),
		upload: (_bytes, key) => {
			world.upload?.();
			uploads.push(key);
			return Promise.resolve(`https://r2.test/${key}`);
		},
	};
	return { asked, covers, state, uploads };
}

function store(...entries: Doc[]) {
	const Entry = new FakeCollection("entry");
	for (const [index, entry] of entries.entries()) {
		Entry.seed({
			coverSource: "github-card",
			kind: "tool",
			ogImage: CARD,
			repoUrl: REPO,
			screenshots: [CARD],
			slug: `tool-${index}`,
			status: "published",
			...entry,
		});
	}
	return { Entry, EntryPictureChange: new FakeCollection("change") };
}

const README_PICTURE = "https://acme.example.com/readme-shot.png";
const SHARED = "https://acme.example.com/share.png";

describe("which entries it takes", () => {
	test("a dry run counts the cards and asks for no service", async () => {
		const models = store(
			{},
			{ ogImage: "https://r2.test/covers/tool/tool-1-card.png?v=abc" },
			{ ogImage: "https://r2.test/covers/tool/tool-2.jpg" },
			{ status: "draft" },
			{ kind: "component" }
		);
		const before = structuredClone(models.Entry.docs);

		const result = await replaceCards(
			models,
			() => {
				throw new Error("a dry run needs no service");
			},
			{ dryRun: true, limit: 1 }
		);

		expect(result).toMatchObject({ cards: 2, replaced: 0, taken: 1 });
		expect(models.Entry.docs).toEqual(before);
		expect(models.EntryPictureChange.docs).toEqual([]);
	});

	test("the next run goes on with the entries not looked at", async () => {
		const models = store({}, {}, {});
		const { covers } = services();
		for (let run = 0; run < 2; run++) {
			await replaceCards(models, () => covers, { limit: 1 });
		}

		expect(
			models.Entry.docs.map((doc) => doc.coverCheckedAt !== undefined)
		).toEqual([true, true, false]);
	});
});

describe("which picture it takes", () => {
	test("one that is stored already, without a question to GitHub", async () => {
		const stored = "https://r2.test/media/shot.png";
		const models = store({
			media: [
				{ height: 64, kind: "image", url: "https://r2.test/i.png", width: 64 },
				{ height: 720, kind: "image", url: stored, width: 1280 },
			],
		});
		const { asked, covers, state } = services();

		const result = await replaceCards(models, () => covers);

		expect(result).toMatchObject({ kept: 0, replaced: 1 });
		expect(models.Entry.docs[0]).toMatchObject({ ogImage: stored });
		expect(models.Entry.docs[0]?.screenshots).not.toContain(CARD);
		expect(asked).toEqual([]);
		expect(state.closed).toBe(1);
	});

	test("a README picture before the website, under a name of its own", async () => {
		const models = store({ homepageUrl: SITE });
		const { covers, uploads } = services({
			repo: repoContent(SITE, `![Screenshot](${README_PICTURE})`),
			shared: SHARED,
			sizes: { [README_PICTURE]: [1280, 720], [SHARED]: [1200, 630] },
		});

		await replaceCards(models, () => covers);

		expect(uploads).toEqual([`covers/tool/tool-0-readme-${VERSION}.png`]);
		expect(models.Entry.docs[0]).toMatchObject({
			coverSource: "readme",
			ogImage: `https://r2.test/${uploads[0]}`,
		});
	});

	test("the picture the website shares, then a screenshot of it", async () => {
		const shared = store({ homepageUrl: SITE });
		const shot = store({ homepageUrl: SITE });
		await replaceCards(
			shared,
			() =>
				services({ shared: SHARED, sizes: { [SHARED]: [1200, 630] } }).covers
		);
		// Another repository card is no better picture.
		await replaceCards(shot, () => services({ shared: CARD }).covers);

		expect(shared.Entry.docs[0]?.coverSource).toBe("og");
		expect(shot.Entry.docs[0]).toMatchObject({
			coverSource: "screenshot",
			ogImage: `https://r2.test/covers/tool/tool-0-shot-${VERSION}.jpg`,
		});
	});

	test.each<[World["browser"], "kept" | "needsBrowser"]>([
		["blank", "kept"],
		["missing", "needsBrowser"],
	])("keeps the card when the browser is %s", async (browser, count) => {
		const models = store({ homepageUrl: SITE });
		const result = await replaceCards(
			models,
			() => services({ browser }).covers
		);

		expect(result).toMatchObject({ [count]: 1, replaced: 0 });
		expect(models.Entry.docs[0]).toMatchObject({
			coverCheckedAt: FIXED_NOW,
			coverSource: "github-card",
			ogImage: CARD,
		});
		expect(models.EntryPictureChange.docs).toEqual([]);
	});
});

describe("a run that does not go to plan", () => {
	test("leaves an entry edited while it worked", async () => {
		const models = store({ homepageUrl: SITE });
		const chosen = "https://r2.test/chosen.png";
		const { covers } = services({
			upload: () => {
				Object.assign(models.Entry.docs[0] ?? {}, { ogImage: chosen });
			},
		});

		const result = await replaceCards(models, () => covers);

		expect(result).toMatchObject({ changed: 1, replaced: 0 });
		expect(models.Entry.docs[0]?.ogImage).toBe(chosen);
	});

	test("goes on after an entry that fails", async () => {
		const models = store({ homepageUrl: SITE }, { homepageUrl: SITE });
		let uploads = 0;
		const { covers } = services({
			upload: () => {
				uploads++;
				if (uploads === 1) {
					throw new Error("storage is down");
				}
			},
		});

		const result = await replaceCards(models, () => covers);

		expect(result).toMatchObject({ errors: 1, replaced: 1 });
	});

	test("stops at GitHub's limit and leaves the rest for later", async () => {
		const models = store({}, {}, {}, {});
		const { asked, covers, state } = services({
			repo: {
				error: "rate limit",
				meta: {},
				retryLater: true,
				state: "unreadable",
				text: "",
				url: REPO,
			},
		});

		const result = await replaceCards(models, () => covers);

		expect(result).toMatchObject({ errors: 0, stopped: true });
		expect(asked.length).toBeLessThan(4);
		expect(
			models.Entry.docs.every((doc) => doc.coverCheckedAt === undefined)
		).toBe(true);
		expect(state.closed).toBe(1);
	});

	test("can be taken back", async () => {
		const models = store({ homepageUrl: SITE });
		await replaceCards(models, () => services().covers);
		expect(models.Entry.docs[0]?.ogImage).not.toBe(CARD);

		await undoPictures(models, "cover");

		expect(models.Entry.docs[0]).toMatchObject({
			coverSource: "github-card",
			ogImage: CARD,
			screenshots: [CARD],
		});
	});
});
