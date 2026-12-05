import { describe, expect, test } from "bun:test";
import { fakeDeps } from "../bulk/fake-store.ts";
import { createMakerLinker } from "../makers/maker-link.ts";
import { FakeEntries, fakeBrands } from "../outlets/fake-outlets.ts";
import { createPublisherBook } from "../outlets/publisher-book.ts";
import { linkMakersStep } from "./makers-step.ts";

function setup(
	tools: Record<string, unknown>[],
	brands: Record<string, unknown>[] = []
) {
	const fake = fakeDeps();
	const Entry = new FakeEntries(tools);
	const Brand = fakeBrands(brands);
	const writes: Record<string, unknown>[] = [];
	const pipeline = {
		...fake.deps,
		models: { ...fake.deps.models, Entry },
		makers: createMakerLinker({
			book: createPublisherBook(Brand),
			Entry,
			log: () => undefined,
		}),
	};
	const write = (fields: Record<string, unknown>) => {
		writes.push(fields);
		return Promise.resolve();
	};
	return { Brand, Entry, fake, pipeline, write, writes };
}

const acme = {
	kind: "tool",
	repoUrl: "https://github.com/acme/tool",
	status: "published",
};

describe("linkMakersStep", () => {
	test("links the tools without a maker and saves the result on the job", async () => {
		const { Entry, pipeline, write, writes } = setup([acme]);
		const result = await linkMakersStep(pipeline, write);
		expect(result).toMatchObject({ created: 1, linked: 1, tools: 1 });
		expect(writes).toEqual([{ "stats.makers": result }]);
		expect(Entry.docs[0]?.brandId).toBeDefined();
	});

	test("saves the result when it only made a news outlet a tool maker", async () => {
		const { Brand, pipeline, write, writes } = setup(
			[{ ...acme, brandId: "w1" }],
			[{ _id: "w1", createdFrom: "news", name: "Writer", slug: "writer" }]
		);
		const result = await linkMakersStep(pipeline, write);
		expect(result).toMatchObject({ linked: 0, tools: 0, unmarked: 1 });
		expect(writes).toEqual([{ "stats.makers": result }]);
		expect(Brand.one({ slug: "writer" })?.createdFrom).toBeUndefined();
	});

	test("saves nothing when nothing was linked", async () => {
		const { pipeline, write, writes } = setup([
			{
				...acme,
				repoUrl: undefined,
				homepageUrl: "https://npmjs.com/package/x",
			},
		]);
		expect(await linkMakersStep(pipeline, write)).toBeUndefined();
		expect(writes).toEqual([]);
	});

	test("does nothing without a linker", async () => {
		const { pipeline, write, writes } = setup([acme]);
		expect(
			await linkMakersStep({ ...pipeline, makers: undefined }, write)
		).toBeUndefined();
		expect(writes).toEqual([]);
	});

	test("never fails the run", async () => {
		const { fake, pipeline, write } = setup([]);
		const broken = {
			...pipeline,
			models: {
				...pipeline.models,
				Entry: {
					find: () => {
						throw new Error("database gone");
					},
				},
			},
		};
		expect(await linkMakersStep(broken, write)).toBeUndefined();
		expect(fake.lines).toContain("auto scrape: makers failed: database gone");
	});

	test("a job write that fails does not fail the run either", async () => {
		const { Entry, fake, pipeline } = setup([acme]);
		const write = () => Promise.reject(new Error("write lost"));
		expect(await linkMakersStep(pipeline, write)).toBeUndefined();
		expect(fake.lines).toContain("auto scrape: makers failed: write lost");
		// The tool was linked before the job write; the next run finds it done.
		expect(Entry.docs[0]?.brandId).toBeDefined();
	});
});
