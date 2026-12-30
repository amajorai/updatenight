import { describe, expect, test } from "bun:test";
import { FakeCollection } from "../bulk/fake-store.ts";
import { undoPictures, writePictures } from "./picture-changes.ts";

const NOW = new Date("2026-12-30T00:00:00.000Z");
const OLD = {
	coverSource: "github-card",
	ogImage: "https://opengraph.githubassets.com/1/acme/tool",
	screenshots: ["https://r2.test/a.png"],
};
const NEW = {
	coverSource: "og",
	ogImage: "https://r2.test/new.png",
	screenshots: ["https://r2.test/new.png", "https://r2.test/a.png"],
};

function store() {
	return {
		Entry: new FakeCollection("entry"),
		EntryPictureChange: new FakeCollection("change"),
	};
}

type Store = ReturnType<typeof store>;

function writeCover(models: Store, _id: string, entry = OLD) {
	return writePictures(models, {
		after: NEW,
		entry: { ...entry, _id },
		job: "cover",
		looked: { coverCheckedAt: NOW },
		unchanged: { homepageUrl: null },
	});
}

describe("writePictures", () => {
	test("stores the pictures and what was there before", async () => {
		const models = store();
		const id = models.Entry.seed({ status: "published", ...OLD });

		expect(await writeCover(models, id)).toBe(true);
		expect(models.Entry.byId(id)).toMatchObject({
			coverCheckedAt: NOW,
			...NEW,
		});
		expect(models.EntryPictureChange.docs).toMatchObject([
			{ after: NEW, before: OLD, entryId: id, job: "cover", state: "written" },
		]);
	});

	test.each([
		["another cover", { ogImage: "https://r2.test/chosen.png" }],
		["another gallery", { screenshots: [] }],
		["another website", { homepageUrl: "https://acme.example.com" }],
		["the entry taken down", { status: "archived" }],
	])("leaves an entry edited during the run: %s", async (_name, edit) => {
		const models = store();
		const id = models.Entry.seed({ status: "published", ...OLD, ...edit });
		const edited = structuredClone(models.Entry.byId(id));

		expect(await writeCover(models, id)).toBe(false);
		expect(models.Entry.byId(id)).toEqual(edited);
		expect(models.EntryPictureChange.docs).toMatchObject([{ state: "left" }]);
	});
});

describe("undoPictures", () => {
	test("a dry run only counts", async () => {
		const models = store();
		const id = models.Entry.seed({ status: "published", ...OLD });
		await writeCover(models, id);

		expect(await undoPictures(models, "cover", { dryRun: true })).toEqual({
			kept: 0,
			restored: 0,
			taken: 1,
			written: 1,
		});
		expect(models.Entry.byId(id)).toMatchObject(NEW);
	});

	test("puts back what the job wrote, once, and keeps later edits", async () => {
		const models = store();
		const first = models.Entry.seed({ status: "published", ...OLD });
		const second = models.Entry.seed({ status: "published", ...OLD });
		await writeCover(models, first);
		await writeCover(models, second);
		const chosen = "https://r2.test/chosen.png";
		Object.assign(models.Entry.byId(second) ?? {}, { ogImage: chosen });

		const result = await undoPictures(models, "cover");

		expect(result).toEqual({ kept: 1, restored: 1, taken: 2, written: 2 });
		expect(models.Entry.byId(first)).toMatchObject(OLD);
		expect(models.Entry.byId(second)?.ogImage).toBe(chosen);
		expect((await undoPictures(models, "cover")).taken).toBe(0);
	});

	test("takes the preview off a component that had none", async () => {
		const models = store();
		const id = models.Entry.seed({ status: "published" });
		await writePictures(models, {
			after: {
				componentPreview: { type: "image", url: "https://r2.test/a.webp" },
			},
			entry: { _id: id },
			job: "preview",
			looked: { previewCheckedAt: NOW },
			unchanged: {},
		});
		expect(models.Entry.byId(id)?.componentPreview).toBeDefined();
		// The undo of the covers does not touch it.
		expect((await undoPictures(models, "cover")).written).toBe(0);

		await undoPictures(models, "preview");

		expect(models.Entry.byId(id)?.componentPreview).toBeUndefined();
	});
});
