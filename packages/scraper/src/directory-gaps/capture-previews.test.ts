import { describe, expect, test } from "bun:test";
import { type Doc, FakeCollection, FIXED_NOW } from "../bulk/fake-store.ts";
import { isCapturedPreview } from "../component-libraries/sync.ts";
import { capturePreviews } from "./capture-previews.ts";
import type { DemoShot } from "./demo-browser.ts";

const SHARE_CARD = "https://ui.example.com/api/og?title=Button";
const KEY_RE = /^component-captures\/entry1-[0-9a-f]{8}\.webp$/;

function store(...components: Doc[]) {
	const Entry = new FakeCollection("entry");
	for (const [index, component] of components.entries()) {
		Entry.seed({
			docsUrl: `https://ui.example.com/docs/part-${index}`,
			kind: "component",
			slug: `part-${index}`,
			status: "published",
			...component,
		});
	}
	return { Entry, EntryPictureChange: new FakeCollection("change") };
}

/** A browser that photographs the address itself, or answers `shots`. */
function services(shots: Record<string, DemoShot | Error> = {}) {
	const pages: string[] = [];
	const uploads: string[] = [];
	const state = { closed: 0, duringUpload: () => undefined as unknown };
	const start = () =>
		Promise.resolve({
			browser: {
				capture: (url: string): Promise<DemoShot> => {
					pages.push(url);
					const shot = shots[url];
					if (shot instanceof Error) {
						return Promise.reject(shot);
					}
					return Promise.resolve(
						shot ?? {
							background: "#fafafa",
							ok: true,
							webp: new TextEncoder().encode(url),
						}
					);
				},
				close: () => {
					state.closed++;
					return Promise.resolve();
				},
			},
			now: () => FIXED_NOW,
			upload: (_bytes: Uint8Array, key: string) => {
				state.duringUpload();
				uploads.push(key);
				return Promise.resolve(`https://r2.test/${key}`);
			},
		});
	return { pages, start, state, uploads };
}

describe("capturePreviews", () => {
	test("a dry run counts what has no picture and opens no browser", async () => {
		const models = store(
			{},
			{ componentPreview: { type: "image", url: SHARE_CARD } },
			{ componentPreview: { type: "image", url: "https://a.test/shot.png" } },
			{ componentPreview: { type: "video", url: "https://a.test/og/a.mp4" } },
			{ status: "draft" },
			{ kind: "tool" },
			{ docsUrl: undefined }
		);
		const before = structuredClone(models.Entry.docs);

		const result = await capturePreviews(
			models,
			() => Promise.reject(new Error("a dry run needs no browser")),
			{ dryRun: true, limit: 1 }
		);

		expect(result).toMatchObject({ captured: 0, components: 2, taken: 1 });
		expect(models.Entry.docs).toEqual(before);
	});

	test("stores the photo where a library sync leaves it alone", async () => {
		const models = store({
			componentPreview: { type: "image", url: SHARE_CARD },
		});
		const { start, state, uploads } = services();

		const result = await capturePreviews(models, start);

		expect(result).toMatchObject({ captured: 1, errors: 0, noDemo: 0 });
		expect(uploads[0]).toMatch(KEY_RE);
		const url = `https://r2.test/${uploads[0]}`;
		expect(isCapturedPreview({ url })).toBe(true);
		expect(models.Entry.docs[0]).toMatchObject({
			componentPreview: { background: "#fafafa", type: "image", url },
			previewCheckedAt: FIXED_NOW,
		});
		expect(models.EntryPictureChange.docs).toMatchObject([
			{ before: { componentPreview: { url: SHARE_CARD } }, job: "preview" },
		]);
		expect(state.closed).toBe(1);
	});

	test("takes no photo of a page that is not the component's own", async () => {
		const models = store(
			{ docsUrl: "https://ui.example.com/" },
			{ docsUrl: "https://ui.example.com/docs#button" },
			{ docsUrl: "https://github.com/acme/ui" },
			{ docsUrl: "https://ui.example.com/docs/all" },
			{ docsUrl: "https://ui.example.com/docs/all" }
		);
		const { pages, start } = services();

		const result = await capturePreviews(models, start);

		expect(result).toMatchObject({ captured: 0, noPage: 5 });
		expect(pages).toEqual([]);
	});

	test("the same photo is never given to two components", async () => {
		const same: DemoShot = {
			background: "#ffffff",
			ok: true,
			webp: new Uint8Array([1, 2, 3]),
		};
		const models = store({}, {});
		const { start } = services({
			"https://ui.example.com/docs/part-0": same,
			"https://ui.example.com/docs/part-1": same,
		});

		expect(await capturePreviews(models, start)).toMatchObject({
			captured: 1,
			noDemo: 1,
		});
	});

	test("a page without a demo, or one that fails, goes to the back", async () => {
		const models = store({}, {}, {});
		const { pages, start } = services({
			"https://ui.example.com/docs/part-0": { ok: false, reason: "no-demo" },
			"https://ui.example.com/docs/part-1": new Error("browser is gone"),
		});

		const first = await capturePreviews(models, start, { limit: 2 });
		await capturePreviews(models, start, { limit: 1 });

		expect(first).toMatchObject({ captured: 0, errors: 1, noDemo: 1 });
		expect(pages.at(-1)).toBe("https://ui.example.com/docs/part-2");
		expect(models.Entry.docs[0]?.componentPreview).toBeUndefined();
	});

	test("leaves a component that got a preview during the run", async () => {
		const models = store({});
		const { start, state } = services();
		const chosen = { type: "image", url: "https://a.test/chosen.png" };
		state.duringUpload = () =>
			Object.assign(models.Entry.docs[0] ?? {}, { componentPreview: chosen });

		const result = await capturePreviews(models, start);

		expect(result).toMatchObject({ captured: 0, changed: 1 });
		expect(models.Entry.docs[0]?.componentPreview).toEqual(chosen);
	});
});
