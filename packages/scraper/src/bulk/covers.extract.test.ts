import { describe, expect, test } from "bun:test";
import { repoContent } from "./covers.fixtures.ts";
import type { PipelineDeps } from "./deps.ts";
import { buildEntryFields, ExtractAnswerSchema } from "./extract.ts";

describe("extract keeps the website and the repo apart", () => {
	const deps = {
		ai: { extractModel: "fake" },
		assertPublicUrl: async () => undefined,
		now: () => new Date("2026-11-29T00:00:00Z"),
		resolveBrandId: async () => undefined,
	} as unknown as PipelineDeps;

	test("a GitHub homepage answer gives way to the repo's website", async () => {
		const answer = ExtractAnswerSchema.parse({
			verdict: "entry",
			kind: "tool",
			name: "Acme",
			homepageUrl: "https://github.com/acme/tool",
			categories: [],
			tags: [],
		});
		const built = await buildEntryFields(
			deps,
			{ url: "https://github.com/acme/tool", kind: "discord" },
			answer,
			{
				...repoContent("https://acme.dev"),
				image: "https://opengraph.githubassets.com/1/acme/tool",
			},
			"tool"
		);
		expect(built?.homepageUrl).toBe("https://acme.dev");
		expect(built?.repoUrl).toBe("https://github.com/acme/tool");
		expect(built?.fields.coverSource).toBe("pending");
	});
});
