import { describe, expect, test } from "bun:test";
import { FIXED_NOW, fakeDeps } from "../bulk/fake-store.ts";
import { BLOG_URL, goodAnswer, PRESS_URL, page } from "../compile/fixtures.ts";
import { compileStep } from "./compile-step.ts";
import { loadAutoSettings } from "./config.ts";

function setup() {
	const fake = fakeDeps({ answer: goodAnswer, content: page });
	const id = fake.News.seed({
		extraSources: [{ name: "Example Press", url: PRESS_URL }],
		postedAt: FIXED_NOW,
		sourceName: "Acme",
		sourceUrl: BLOG_URL,
		status: "published",
		title: "Acme releases Rocket 3",
	});
	const writes: Record<string, unknown>[] = [];
	const write = (fields: Record<string, unknown>) => {
		writes.push(fields);
		return Promise.resolve();
	};
	return { ...fake, id, write, writes };
}

describe("compileStep", () => {
	test("does nothing with the settings of a plain server", async () => {
		const { deps, fetched, id, News, prompts, write, writes } = setup();
		const settings = loadAutoSettings({ AUTO_SCRAPE_ENABLED: "true" });
		expect(await compileStep(deps, settings, [], write)).toBeUndefined();
		expect({ fetched, prompts, writes }).toEqual({
			fetched: [],
			prompts: [],
			writes: [],
		});
		expect(News.byId(id)?.compiled).toBeUndefined();
	});

	test("compiles and saves the result on the job once it is on", async () => {
		const { deps, id, News, write, writes } = setup();
		const settings = loadAutoSettings({ AUTO_SCRAPE_COMPILE: "true" });
		const result = await compileStep(deps, settings, [], write);
		expect(result).toEqual({
			asked: 1,
			compiled: 1,
			failed: 0,
			linked: 0,
			refused: 0,
			skipped: 0,
		});
		expect(writes).toEqual([{ "stats.compiled": result }]);
		expect(News.byId(id)?.compiled).toBeDefined();
	});

	test("never fails the run", async () => {
		const { deps, lines, write } = setup();
		const models = {
			...deps.models,
			RawSource: {
				find: () => {
					throw new Error("database gone");
				},
			},
		};
		expect(
			await compileStep({ ...deps, models }, { compilePerDay: 1 }, [], write)
		).toBeUndefined();
		expect(lines).toContain("auto scrape: compiled failed: database gone");
	});
});
