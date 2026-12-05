import { describe, expect, test } from "bun:test";
import { fakeDeps } from "../bulk/fake-store.ts";
import { FakeNews, fakeBrands } from "../outlets/fake-outlets.ts";
import { createOutletLinker } from "../outlets/outlet-link.ts";
import { createPublisherBook } from "../outlets/publisher-book.ts";
import { linkOutletsStep } from "./outlets-step.ts";

function setup(stories: Record<string, unknown>[]) {
	const fake = fakeDeps();
	const News = new FakeNews(stories);
	const writes: Record<string, unknown>[] = [];
	const pipeline = {
		...fake.deps,
		models: { ...fake.deps.models, News },
		outlets: createOutletLinker({
			book: createPublisherBook(fakeBrands()),
			log: () => undefined,
		}),
	};
	const write = (fields: Record<string, unknown>) => {
		writes.push(fields);
		return Promise.resolve();
	};
	return { fake, News, pipeline, write, writes };
}

describe("linkOutletsStep", () => {
	test("links the stories without an outlet and saves the result on the job", async () => {
		const { News, pipeline, write, writes } = setup([
			{ sourceName: "The Verge", sourceUrl: "https://theverge.com/a" },
		]);
		const result = await linkOutletsStep(pipeline, write);
		expect(result).toMatchObject({ created: 1, linked: 1, stories: 1 });
		expect(writes).toEqual([{ "stats.outlets": result }]);
		expect(News.docs[0]?.brandId).toBeDefined();
	});

	test("saves nothing when nothing was linked", async () => {
		const { pipeline, write, writes } = setup([
			{ sourceName: "Someone", sourceUrl: "https://x.com/i/status/1" },
		]);
		expect(await linkOutletsStep(pipeline, write)).toBeUndefined();
		expect(writes).toEqual([]);
	});

	test("does nothing without a linker", async () => {
		const { pipeline, write, writes } = setup([
			{ sourceName: "The Verge", sourceUrl: "https://theverge.com/a" },
		]);
		expect(
			await linkOutletsStep({ ...pipeline, outlets: undefined }, write)
		).toBeUndefined();
		expect(writes).toEqual([]);
	});

	test("never fails the run", async () => {
		const { fake, pipeline, write } = setup([]);
		const broken = {
			...pipeline,
			models: {
				...pipeline.models,
				News: {
					find: () => {
						throw new Error("database gone");
					},
				},
			},
		};
		expect(await linkOutletsStep(broken, write)).toBeUndefined();
		expect(fake.lines).toContain("auto scrape: outlets failed: database gone");
	});

	test("a job write that fails does not fail the run either", async () => {
		const { fake, pipeline } = setup([
			{ sourceName: "The Verge", sourceUrl: "https://theverge.com/a" },
		]);
		const write = () => Promise.reject(new Error("write lost"));
		expect(await linkOutletsStep(pipeline, write)).toBeUndefined();
		expect(fake.lines).toContain("auto scrape: outlets failed: write lost");
	});
});
