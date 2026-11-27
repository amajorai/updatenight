import { beforeEach, describe, expect, it, mock } from "bun:test";

process.env.SKIP_ENV_VALIDATION = "1";

const vector = [0.1, 0.2, 0.3];
let cached: number[] | null = null;
const steps: string[] = [];
const getCachedQueryEmbedding = mock(async (_key: string) => cached);
const setCachedQueryEmbedding = mock(async () => undefined);
const searchByVector = mock(async (_input: Record<string, unknown>) => [
	{ entryId: "entry-1", kind: "tool", score: 0.9 },
]);
const providerEmbed = mock(() => {
	steps.push("provider");
	return Promise.resolve({ embedding: vector });
});

mock.module("@updatenight/db", () => ({
	getCachedQueryEmbedding,
	searchByVector,
	setCachedQueryEmbedding,
}));
mock.module("@updatenight/env/server", () => ({
	env: { EMBEDDING_MODEL: "test-embedding-model" },
}));
mock.module("@ai-sdk/google", () => ({
	createGoogleGenerativeAI: () => ({ textEmbeddingModel: () => ({}) }),
}));
mock.module("ai", () => ({ embed: providerEmbed, embedMany: mock() }));

const { embedWithCache } = await import("./embed.ts");
const { semanticSearch } = await import("./search.ts");

beforeEach(() => {
	cached = null;
	steps.length = 0;
	getCachedQueryEmbedding.mockClear();
	setCachedQueryEmbedding.mockClear();
	searchByVector.mockClear();
	providerEmbed.mockClear();
});

describe("query embedding cache", () => {
	it("reports a cache hit and calls neither the provider nor the hook", async () => {
		cached = vector;
		const beforeProviderCall = mock(() => {
			steps.push("hook");
		});

		const result = await embedWithCache("  Pixel   ART ", {
			beforeProviderCall,
		});

		expect(result).toEqual({ embedding: vector, cacheHit: true });
		expect(getCachedQueryEmbedding).toHaveBeenCalledWith(
			"pixel art:test-embedding-model"
		);
		expect(beforeProviderCall).not.toHaveBeenCalled();
		expect(providerEmbed).not.toHaveBeenCalled();
	});

	it("reports a miss and runs the hook before the provider call", async () => {
		const beforeProviderCall = mock(() => {
			steps.push("hook");
		});

		const result = await embedWithCache("pixel art", { beforeProviderCall });

		expect(result).toEqual({ embedding: vector, cacheHit: false });
		expect(steps).toEqual(["hook", "provider"]);
		expect(setCachedQueryEmbedding).toHaveBeenCalledTimes(1);
	});

	it("does not call the provider when the hook refuses", async () => {
		const refusal = new Error("budget used up");

		await expect(
			embedWithCache("pixel art", {
				beforeProviderCall: () => {
					throw refusal;
				},
			})
		).rejects.toBe(refusal);
		expect(providerEmbed).not.toHaveBeenCalled();
		expect(setCachedQueryEmbedding).not.toHaveBeenCalled();
	});

	it("treats a failing cache read as a miss, so the call is still budgeted", async () => {
		getCachedQueryEmbedding.mockImplementationOnce(() =>
			Promise.reject(new Error("cache offline"))
		);
		const beforeProviderCall = mock(() => undefined);

		const result = await embedWithCache("pixel art", { beforeProviderCall });

		expect(result.cacheHit).toBe(false);
		expect(beforeProviderCall).toHaveBeenCalledTimes(1);
	});
});

describe("semantic search", () => {
	it("passes the hook on, so only an uncached query is charged", async () => {
		const beforeUncachedEmbedding = mock(() => undefined);

		await semanticSearch("pixel art", { beforeUncachedEmbedding, limit: 5 });
		expect(beforeUncachedEmbedding).toHaveBeenCalledTimes(1);
		expect(searchByVector).toHaveBeenCalledWith({
			vec: vector,
			kind: undefined,
			limit: 5,
		});

		cached = vector;
		await semanticSearch("pixel art", { beforeUncachedEmbedding });
		expect(beforeUncachedEmbedding).toHaveBeenCalledTimes(1);
	});

	it("runs no vector search when the hook refuses", async () => {
		await expect(
			semanticSearch("pixel art", {
				beforeUncachedEmbedding: () => {
					throw new Error("budget used up");
				},
			})
		).rejects.toThrow("budget used up");
		expect(searchByVector).not.toHaveBeenCalled();
	});
});
