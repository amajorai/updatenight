import { describe, expect, test } from "bun:test";
import type { Doc } from "../bulk/fake-store.ts";
import { publishedTool, sweepSetup } from "./fake-makers.ts";

/** A news outlet with this id, whose GitHub owner is its own name. */
function outlet(id: string, name: string): Doc {
	const slug = name.toLowerCase();
	return {
		_id: id,
		createdFrom: "news",
		name,
		outletKey: `github.com/${slug}`,
		slug,
	};
}

/** A published tool of Writer's GitHub owner, with no maker yet. */
const joinsWriter = publishedTool({
	name: "x",
	repoUrl: "https://github.com/writer/x",
});
/** A published tool linked to the brand `id` in an earlier run. */
const linkedTo = (id: string) =>
	publishedTool({ name: `tool of ${id}`, brandId: id });

describe("linkEntryMakers: news outlets now tool makers, through both doors", () => {
	test("a published tool that joins a news outlet counts it in the result and the summary line", async () => {
		const { Brand, Entry, lines, run } = sweepSetup(
			[joinsWriter],
			[outlet("w1", "Writer")]
		);
		expect(await run()).toMatchObject({ linked: 1, matched: 1, unmarked: 1 });
		expect(Entry.one({ name: "x" })?.brandId).toBe("w1");
		expect(Brand.one({ slug: "writer" })?.createdFrom).toBeUndefined();
		expect(lines).toContain(
			"maker: Writer now makes tools (github.com/writer)"
		);
		expect(lines.at(-1)).toContain("1 news outlets now tool makers, 0 errors");
	});

	test("one outlet through each door counts 2, and a dry run counts the same and writes no brand", async () => {
		const tools = [joinsWriter, linkedTo("p1")];
		const brands = [outlet("w1", "Writer"), outlet("p1", "Paper")];
		const real = sweepSetup(tools, brands);
		const counted = await real.run();
		expect(counted).toMatchObject({ errors: 0, linked: 1, unmarked: 2 });
		expect(real.Brand.one({ slug: "writer" })?.createdFrom).toBeUndefined();
		expect(real.Brand.one({ slug: "paper" })?.createdFrom).toBeUndefined();
		expect(real.lines.at(-1)).toContain("2 news outlets now tool makers");

		const dry = sweepSetup(tools, brands, true);
		const would = await dry.run();
		expect(would).toEqual(counted);
		expect(dry.Brand.updates).toEqual([]);
		expect(dry.Brand.docs.map((brand) => brand.createdFrom)).toEqual([
			"news",
			"news",
		]);
		expect(dry.lines).toContain(
			"maker (dry run): Writer now makes tools (github.com/writer)"
		);
		expect(dry.lines).toContain(
			"maker (dry run): Paper now makes tools (a tool published)"
		);
		expect(dry.lines.at(-1)).toContain(
			"makers (dry run): 1 tools without a maker"
		);
		expect(dry.lines.at(-1)).toContain("2 news outlets now tool makers");
	});

	for (const dryRun of [false, true]) {
		test(`an outlet both doors would touch counts once${dryRun ? " (dry run)" : ""}`, async () => {
			const { Brand, lines, run } = sweepSetup(
				[joinsWriter, linkedTo("w1")],
				[outlet("w1", "Writer")],
				dryRun
			);
			expect(await run()).toMatchObject({ errors: 0, unmarked: 1 });
			expect(
				lines.filter((line) => line.includes("Writer now makes tools"))
			).toHaveLength(1);
			expect(lines.at(-1)).toContain("1 news outlets now tool makers");
			expect(Brand.one({ slug: "writer" })?.createdFrom).toBe(
				dryRun ? "news" : undefined
			);
		});
	}

	test("a failed read of the published tools still counts the outlets the link loop unmarked", async () => {
		const { Entry, lines, run } = sweepSetup(
			[joinsWriter],
			[outlet("w1", "Writer")]
		);
		Entry.distinct = () => Promise.reject(new Error("database gone"));
		expect(await run()).toMatchObject({ errors: 1, linked: 1, unmarked: 1 });
		expect(lines).toContain(
			"makers: the news marks were not checked: database gone"
		);
	});
});
