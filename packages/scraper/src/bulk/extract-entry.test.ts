import { describe, expect, test } from "bun:test";
import { z } from "zod";
import type { MakerTool } from "../makers/maker-link.ts";
import { buildEntryFields, ExtractAnswerSchema } from "./extract-entry.ts";
import { fakeDeps, okPage } from "./fake-store.ts";

const row = { kind: "discord", ref: "m1", url: "https://acme.dev" };

function answer(fields: Record<string, unknown> = {}) {
	return ExtractAnswerSchema.parse({
		verdict: "entry",
		kind: "tool",
		name: "Acme",
		tagline: "Deploy previews",
		description: "Acme builds a preview deployment for each pull request.",
		homepageUrl: "https://acme.dev",
		repoUrl: "https://github.com/acme/acme",
		categories: ["devops"],
		confidence: 0.9,
		...fields,
	});
}

function setup(resolved: () => Promise<string | undefined>) {
	const fake = fakeDeps();
	const asked: MakerTool[] = [];
	fake.deps.resolveBrandId = resolved;
	fake.deps.makers = {
		brandIdFor: (tool) => {
			asked.push(tool);
			return Promise.resolve("maker1");
		},
		knownMaker: () => Promise.reject(new Error("not used")),
		makerFor: () => Promise.reject(new Error("not used")),
		toolMakers: () => Promise.reject(new Error("not used")),
	};
	const build = (fields: Record<string, unknown> = {}) =>
		buildEntryFields(
			fake.deps,
			row,
			answer(fields),
			okPage("https://acme.dev"),
			"tool"
		);
	return { asked, build, fake };
}

describe("ExtractAnswerSchema", () => {
	test("an entry without a name at the top level is refused and says why", () => {
		for (const fields of [
			{ name: undefined },
			{ name: "  " },
			{ name: undefined, product: { name: "three.js" } },
		]) {
			expect(() => answer(fields)).toThrow("answer had no product name");
		}
	});

	test("an article or a dead page needs no name", () => {
		expect(ExtractAnswerSchema.parse({ verdict: "news" }).verdict).toBe("news");
		expect(ExtractAnswerSchema.parse({ verdict: "dead" }).verdict).toBe("dead");
	});

	test("the model still gets the shape of an object to fill in", () => {
		const shape = z.toJSONSchema(ExtractAnswerSchema, {
			io: "input",
			unrepresentable: "any",
		});
		expect(shape.type).toBe("object");
		expect(Object.keys(shape.properties ?? {})).toContain("name");
	});
});

describe("buildEntryFields: the maker", () => {
	test("the publisher the AI names comes first", async () => {
		const { asked, build } = setup(() => Promise.resolve("brand1"));
		expect((await build())?.fields.brandId).toBe("brand1");
		expect(asked).toEqual([]);
	});

	test("without one, the maker the tool's addresses name", async () => {
		const { asked, build } = setup(() => Promise.resolve(undefined));
		expect((await build())?.fields.brandId).toBe("maker1");
		expect(asked).toEqual([
			{
				homepageUrl: "https://acme.dev",
				name: "Acme",
				repoUrl: "https://github.com/acme/acme",
				status: "published",
			},
		]);
	});

	test("a draft is asked for as a draft, so it only joins a maker that exists", async () => {
		const { asked, fake } = setup(() => Promise.resolve(undefined));
		await buildEntryFields(
			fake.deps,
			row,
			answer(),
			{ ...okPage("https://acme.dev"), state: "unreadable" },
			"tool"
		);
		expect(asked.map((tool) => tool.status)).toEqual(["draft"]);
	});

	test("when the AI's lookup fails, the maker too", async () => {
		const { build } = setup(() => Promise.reject(new Error("brand db down")));
		expect((await build())?.fields.brandId).toBe("maker1");
	});

	test("a component gets no maker of its own", async () => {
		const { asked, build } = setup(() => Promise.resolve(undefined));
		const built = await build({ kind: "component" });
		expect(built?.fields.brandId).toBeUndefined();
		expect(asked).toEqual([]);
	});

	test("a component has no library, so it waits as a draft", async () => {
		const { build } = setup(() => Promise.resolve(undefined));
		const component = (await build({ kind: "component" }))?.fields;
		expect(component?.status).toBe("draft");
		expect(component?.publishedAt).toBeUndefined();
		expect((await build())?.fields.status).toBe("published");
	});

	test("without a maker linker the tool is written without one", async () => {
		const { build, fake } = setup(() => Promise.resolve(undefined));
		fake.deps.makers = undefined;
		expect((await build())?.fields.brandId).toBeUndefined();
	});
});
