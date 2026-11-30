import { describe, expect, test } from "bun:test";
import { fakePipelineDeps } from "../testing/pipeline-deps.ts";
import { repoContent } from "./covers.fixtures.ts";
import { buildEntryFields, ExtractAnswerSchema } from "./extract.ts";

describe("extract keeps the website and the repo apart", () => {
	const { deps } = fakePipelineDeps();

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
