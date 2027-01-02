import { describe, expect, test } from "bun:test";
import { FakeEntryModel } from "../testing/fake-entry-model.ts";
import { FakeScrapeJobModel } from "../testing/fake-scrape-job-model.ts";
import {
	fakeAi,
	fakePipelineDeps,
	noClaudeLogin,
} from "../testing/pipeline-deps.ts";
import { planEntry, runNormalizeCategories } from "./normalize-categories.ts";

describe("planning one entry", () => {
	test("maps synonyms, keeps the free text as a tag and keeps old tags first", () => {
		const plan = planEntry(
			{
				_id: "e1",
				categories: ["devops", "Quantum Widgets"],
				tags: ["rust"],
			},
			new Map()
		);
		expect(plan).toEqual({
			id: "e1",
			categories: ["DevOps and Cloud"],
			tags: ["rust", "quantum-widgets"],
			changed: true,
		});
	});

	test("adds the model's mapping once, up to 3 categories", () => {
		const map = new Map([
			["Quantum Widgets", "Developer Tools" as const],
			["Vibes", null],
			["Spreadsheets", "Productivity" as const],
		]);
		expect(
			planEntry(
				{ _id: "e1", categories: ["Quantum Widgets", "Vibes"], tags: [] },
				map
			)
		).toMatchObject({
			categories: ["Developer Tools"],
			tags: ["quantum-widgets", "vibes"],
		});
		const full = planEntry(
			{
				_id: "e2",
				categories: ["llm", "mcp", "security", "Spreadsheets"],
			},
			map
		);
		expect(full.categories).toEqual(["LLMs and Models", "MCP", "Security"]);
		expect(full.tags).toEqual(["spreadsheets"]);
	});

	test("an entry already on the taxonomy does not change", () => {
		const plan = planEntry(
			{ _id: "e1", categories: ["Developer Tools"], tags: ["cli"] },
			new Map()
		);
		expect(plan.changed).toBe(false);
		expect(planEntry({ _id: "e2" }, new Map())).toMatchObject({
			categories: [],
			tags: [],
			changed: false,
		});
	});

	test("a tag that already exists is not added twice", () => {
		const plan = planEntry(
			{ _id: "e1", categories: ["Quantum Widgets"], tags: ["quantum-widgets"] },
			new Map()
		);
		expect(plan.tags).toEqual(["quantum-widgets"]);
		expect(plan.changed).toBe(true);
	});
});

function fakeDeps(
	Entry: FakeEntryModel,
	answer: unknown,
	options: { login?: boolean } = {}
) {
	const { ai, prompts } = fakeAi(
		answer,
		options.login === false ? { requireLogin: noClaudeLogin() } : {}
	);
	const ScrapeJob = new FakeScrapeJobModel();
	const { deps, lines } = fakePipelineDeps({
		ai,
		models: { Entry, ScrapeJob },
	});
	return { deps, jobSaves: ScrapeJob.saves, logs: lines, prompts };
}

function seedEntries() {
	return new FakeEntryModel([
		{
			_id: "a",
			kind: "tool",
			slug: "a",
			categories: ["devops", "Quantum Widgets"],
			tags: [],
		},
		{
			_id: "b",
			kind: "tool",
			slug: "b",
			categories: ["Developer Tools"],
			tags: ["cli"],
		},
		{
			_id: "c",
			kind: "tool",
			slug: "c",
			categories: ["Spreadsheets", "Quantum Widgets"],
			tags: [],
		},
	]);
}

describe("normalize-categories stage", () => {
	test("asks the model once about the unmatched values and writes changed entries", async () => {
		const Entry = seedEntries();
		const { deps, jobSaves, prompts } = fakeDeps(Entry, {
			map: {
				"Quantum Widgets": "Developer Tools",
				Spreadsheets: "Not A Category",
				Injected: "Security",
			},
		});
		const stats = await runNormalizeCategories(deps);
		expect(stats).toEqual({
			entries: 3,
			changed: 2,
			unmatched: 2,
			mappedByModel: 1,
		});
		expect(prompts).toHaveLength(1);
		expect(prompts[0]?.prompt).toContain(
			'<values>\n["Quantum Widgets","Spreadsheets"]\n</values>'
		);
		expect(prompts[0]?.system).toContain('"Developer Tools"');
		expect(Entry.docs).toEqual([
			{
				_id: "a",
				kind: "tool",
				slug: "a",
				categories: ["DevOps and Cloud", "Developer Tools"],
				tags: ["quantum-widgets"],
			},
			{
				_id: "b",
				kind: "tool",
				slug: "b",
				categories: ["Developer Tools"],
				tags: ["cli"],
			},
			{
				_id: "c",
				kind: "tool",
				slug: "c",
				categories: ["Developer Tools"],
				tags: ["spreadsheets", "quantum-widgets"],
			},
		]);
		expect(jobSaves.at(-1)).toMatchObject({
			status: "done",
			stats: { "normalize-categories": { entries: 3, changed: 2 } },
		});
	});

	test("a malformed answer maps nothing but still keeps the text as tags", async () => {
		const Entry = seedEntries();
		const { deps } = fakeDeps(Entry, { map: "nope" });
		const stats = await runNormalizeCategories(deps);
		expect(stats.mappedByModel).toBe(0);
		expect(Entry.docs[0]).toEqual({
			_id: "a",
			kind: "tool",
			slug: "a",
			categories: ["DevOps and Cloud"],
			tags: ["quantum-widgets"],
		});
	});

	test("a dry run asks nothing and writes nothing", async () => {
		const Entry = seedEntries();
		const before = structuredClone(Entry.docs);
		const { deps, jobSaves, logs, prompts } = fakeDeps(
			Entry,
			{},
			{ login: false }
		);
		const stats = await runNormalizeCategories(deps, { dryRun: true });
		expect(stats).toEqual({
			entries: 3,
			changed: 2,
			unmatched: 2,
			mappedByModel: 0,
		});
		expect(prompts).toHaveLength(0);
		expect(jobSaves).toHaveLength(0);
		expect(Entry.docs).toEqual(before);
		expect(logs).toContain(
			'  tool/a {"categories":["devops","Quantum Widgets"],"tags":[]} -> {"categories":["DevOps and Cloud"],"tags":["quantum-widgets"]}'
		);
		expect(logs).toContain(
			'  tool/c {"categories":["Spreadsheets","Quantum Widgets"],"tags":[]} -> {"categories":[],"tags":["spreadsheets","quantum-widgets"]} (no category left)'
		);
		expect(logs.at(-1)).toContain("would change");
	});

	test("without AI a write does what the dry run listed", async () => {
		const Entry = seedEntries();
		const { deps, logs, prompts } = fakeDeps(Entry, {}, { login: false });
		const changes = () => logs.filter((line) => line.startsWith("  tool/"));
		await runNormalizeCategories(deps, { dryRun: true, noAi: true });
		const listed = changes();
		expect(listed).toHaveLength(2);
		await runNormalizeCategories(deps, { noAi: true });
		expect(prompts).toHaveLength(0);
		expect(changes().slice(2)).toEqual(listed);
		expect(Entry.docs[2]).toMatchObject({
			categories: [],
			tags: ["spreadsheets", "quantum-widgets"],
		});
	});

	test("leaves single components alone and takes their library (#687)", async () => {
		const words = { categories: ["components"], tags: [] };
		const Entry = new FakeEntryModel([
			{ _id: "a", kind: "component", slug: "a", ...words },
			{ _id: "b", kind: "component-library", slug: "b", ...words },
		]);
		const { deps } = fakeDeps(Entry, {}, { login: false });
		const stats = await runNormalizeCategories(deps, { noAi: true });
		expect(stats).toMatchObject({ changed: 1, entries: 1 });
		expect(Entry.docs.map(({ categories }) => categories)).toEqual([
			["components"],
			["UI Components"],
		]);
	});

	test("without a Claude login the stage stops before any write", async () => {
		const Entry = seedEntries();
		const before = structuredClone(Entry.docs);
		const { deps } = fakeDeps(Entry, {}, { login: false });
		await expect(runNormalizeCategories(deps)).rejects.toThrow(
			"no Claude login"
		);
		expect(Entry.docs).toEqual(before);
	});

	test("asks nothing when every value already maps", async () => {
		const Entry = new FakeEntryModel([
			{ _id: "a", kind: "tool", slug: "a", categories: ["devops"], tags: [] },
		]);
		const { deps, prompts } = fakeDeps(Entry, {}, { login: false });
		const stats = await runNormalizeCategories(deps);
		expect(prompts).toHaveLength(0);
		expect(stats).toMatchObject({ changed: 1, unmatched: 0 });
		expect(Entry.docs[0]?.categories).toEqual(["DevOps and Cloud"]);
	});
});
