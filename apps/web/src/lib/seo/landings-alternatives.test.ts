import { beforeEach, describe, expect, it, mock } from "bun:test";
import { ApiError } from "@/src/lib/api-error";

// What the API answers per path; a path that is not here is a 404.
let answers: Record<string, unknown> = {};

mock.module("@/src/lib/public-api", () => ({
	publicFetch: (path: string) => {
		const answer = answers[path.split("&limit")[0] ?? path];
		return answer === undefined
			? Promise.reject(new ApiError(404, path))
			: Promise.resolve(answer);
	},
}));

const { fetchAlternatives } = await import("./landings-data");

const KEPT = {
	_id: "e1",
	kind: "tool",
	slug: "new-name",
	name: "New Name",
	tagline: "A tool",
	categories: [],
};

/** Where the loader sends the visitor, or null when it stays. */
async function movedTo(
	kind: "mcp" | "skill" | "tool",
	slug: string
): Promise<string | null> {
	try {
		await fetchAlternatives(kind, slug);
		return null;
	} catch (error) {
		// NEXT_REDIRECT;replace;<address>;308;
		return String((error as { digest?: unknown }).digest);
	}
}

beforeEach(() => {
	answers = {};
});

describe("the alternatives of a merged entry", () => {
	it("move to the address of the kept entry", async () => {
		answers = {
			"/api/entries/tool/old-name": KEPT,
			"/api/entries/skill/old-name": { ...KEPT, kind: "skill" },
		};
		const tool = await movedTo("tool", "old-name");
		expect(tool).toContain(";/tools/new-name/alternatives;308");
		const skill = await movedTo("skill", "old-name");
		expect(skill).toContain(";/skills/new-name/alternatives;308");
	});

	it("stay at the address of an entry that was not merged", async () => {
		answers = { "/api/entries/tool/new-name": KEPT };
		expect(await movedTo("tool", "new-name")).toBeNull();
		const data = await fetchAlternatives("tool", "new-name");
		expect(data?.entry.slug).toBe("new-name");
	});

	it("are not found for an unknown entry", async () => {
		expect(await fetchAlternatives("tool", "nothing")).toBeNull();
	});
});
