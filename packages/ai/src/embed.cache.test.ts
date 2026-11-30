import { beforeEach, describe, expect, it, mock } from "bun:test";
import { readFile } from "node:fs/promises";

process.env.SKIP_ENV_VALIDATION = "1";

const vector = [0.1, 0.2, 0.3];
let cached: number[] | null = null;
const steps: string[] = [];
const getCachedQueryEmbedding = mock(async (_key: string) => cached);
const setCachedQueryEmbedding = mock(async () => undefined);
const searchByVector = mock(async (_input: Record<string, unknown>) => [
	{ entryId: "entry-1", kind: "tool", score: 0.9 },
]);
const upsertChunks = mock(async (_input: Record<string, unknown>) => undefined);
const providerEmbed = mock((_input: Record<string, unknown>) => {
	steps.push("provider");
	return Promise.resolve({ embedding: vector });
});
const providerEmbedMany = mock((input: { values: string[] }) =>
	Promise.resolve({ embeddings: input.values.map(() => vector) })
);

const TEST_MODEL = "test-embedding-model";
const testEnv: {
	EMBEDDING_MODEL: string;
	OPENCODE_API_KEY?: string;
	OPENCODE_BASE_URL?: string;
} = { EMBEDDING_MODEL: TEST_MODEL };
const OPENCODE_KEY = "opencode-test-key-value";
const realFetch = globalThis.fetch;

mock.module("@updatenight/db", () => ({
	getCachedQueryEmbedding,
	searchByVector,
	setCachedQueryEmbedding,
	upsertChunks,
}));
mock.module("@updatenight/env/server", () => ({ env: testEnv }));
mock.module("@ai-sdk/google", () => ({
	createGoogleGenerativeAI: () => ({ textEmbeddingModel: () => ({}) }),
}));
mock.module("ai", () => ({
	embed: providerEmbed,
	embedMany: providerEmbedMany,
}));

const {
	documentEmbeddingText,
	EMBEDDING_DIMENSIONS,
	embedBatch,
	embedEntry,
	embeddingProvider,
	embedWithCache,
	queryEmbeddingText,
} = await import("./embed.ts");
const { semanticSearch } = await import("./search.ts");

const RE_VECTOR_COLUMN = /vector\((\d+)\)/g;

beforeEach(() => {
	cached = null;
	steps.length = 0;
	testEnv.EMBEDDING_MODEL = TEST_MODEL;
	testEnv.OPENCODE_API_KEY = undefined;
	testEnv.OPENCODE_BASE_URL = undefined;
	globalThis.fetch = realFetch;
	getCachedQueryEmbedding.mockClear();
	setCachedQueryEmbedding.mockClear();
	searchByVector.mockClear();
	upsertChunks.mockClear();
	providerEmbed.mockClear();
	providerEmbedMany.mockClear();
});

describe("embedding request", () => {
	it("writes the task into the text for Gemini Embedding 2 only", () => {
		expect(queryEmbeddingText("pixel art", "gemini-embedding-2")).toBe(
			"task: search result | query: pixel art"
		);
		expect(
			documentEmbeddingText(
				"Draws sprites.",
				" Pixel\n Lab ",
				"gemini-embedding-2"
			)
		).toBe("title: Pixel Lab | text: Draws sprites.");
		expect(
			documentEmbeddingText("Text.", undefined, "gemini-embedding-2")
		).toBe("title: none | text: Text.");
		expect(queryEmbeddingText("pixel art", "gemini-embedding-001")).toBe(
			"pixel art"
		);
		expect(documentEmbeddingText("Text.", "Name", "gemini-embedding-001")).toBe(
			"Text."
		);
	});

	it("asks for vectors as long as the columns that store them", async () => {
		const sql = await readFile(
			new URL("../../db/src/pg.ts", import.meta.url),
			"utf8"
		);
		const widths = [...sql.matchAll(RE_VECTOR_COLUMN)].map((m) => Number(m[1]));

		expect(widths.length).toBeGreaterThan(0);
		expect(new Set(widths)).toEqual(new Set([EMBEDDING_DIMENSIONS]));

		await embedWithCache("pixel art");
		expect(providerEmbed.mock.calls[0]?.[0]).toMatchObject({
			value: "pixel art",
			providerOptions: {
				google: { outputDimensionality: EMBEDDING_DIMENSIONS },
			},
		});
	});

	it("sends a query to Gemini Embedding 2 as a search task", async () => {
		testEnv.EMBEDDING_MODEL = "gemini-embedding-2";

		await embedWithCache("Pixel Art");

		expect(providerEmbed.mock.calls[0]?.[0]).toMatchObject({
			value: "task: search result | query: Pixel Art",
		});
		expect(getCachedQueryEmbedding).toHaveBeenCalledWith(
			"pixel art:gemini-embedding-2"
		);
	});

	it("embeds an entry as titled pieces, at most 100 per request", async () => {
		testEnv.EMBEDDING_MODEL = "gemini-embedding-2";
		const paragraph = `${"word ".repeat(180).trim()}.`;
		const description = Array.from({ length: 130 }, () => paragraph).join(
			"\n\n"
		);

		await embedEntry({
			_id: "entry-1",
			kind: "tool",
			name: "Pixel Lab",
			description,
		});

		const batches = providerEmbedMany.mock.calls.map((call) => call[0].values);
		const sent = batches.flat();
		expect(batches.length).toBeGreaterThan(1);
		expect(batches.every((batch) => batch.length <= 100)).toBe(true);
		expect(
			sent.every((text) => text.startsWith("title: Pixel Lab | text: "))
		).toBe(true);
		const stored = upsertChunks.mock.calls[0]?.[0] as {
			model: string;
			vecs: number[][];
		};
		expect(stored.model).toBe("gemini-embedding-2");
		expect(stored.vecs).toHaveLength(sent.length);
	});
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
			`pixel art:${TEST_MODEL}`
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

interface OpenCodeRequest {
	body: { dimensions: number; input: string[]; model: string };
	headers: Record<string, string>;
	url: string;
}

/** Stands in for the OpenCode endpoint and records what it was asked. */
function fakeOpenCode(
	answer: (request: OpenCodeRequest) => Response
): OpenCodeRequest[] {
	const requests: OpenCodeRequest[] = [];
	globalThis.fetch = ((url: string | URL | Request, init?: RequestInit) => {
		const request: OpenCodeRequest = {
			url: String(url),
			headers: init?.headers as Record<string, string>,
			body: JSON.parse(String(init?.body)),
		};
		requests.push(request);
		return Promise.resolve(answer(request));
	}) as typeof fetch;
	return requests;
}

function vectorOf(value: number): number[] {
	return Array.from({ length: EMBEDDING_DIMENSIONS }, () => value);
}

function vectorsAnswer(request: OpenCodeRequest): Response {
	// Answered in reverse order: the index field says where each vector goes.
	const data = request.body.input
		.map((_text, index) => ({ index, embedding: vectorOf(index) }))
		.reverse();
	return Response.json({ data });
}

describe("embedding through OpenCode", () => {
	it("is chosen by the OpenCode key, a blank key does not count", () => {
		expect(embeddingProvider({})).toBe("google");
		expect(embeddingProvider({ OPENCODE_API_KEY: "  " })).toBe("google");
		expect(embeddingProvider({ OPENCODE_API_KEY: "key" })).toBe("opencode");
	});

	it("asks OpenCode for the query vector and not Google", async () => {
		testEnv.EMBEDDING_MODEL = "gemini-embedding-2";
		testEnv.OPENCODE_API_KEY = OPENCODE_KEY;
		const requests = fakeOpenCode(vectorsAnswer);

		const result = await embedWithCache("Pixel Art");

		expect(result).toEqual({ embedding: vectorOf(0), cacheHit: false });
		expect(providerEmbed).not.toHaveBeenCalled();
		expect(requests).toHaveLength(1);
		expect(requests[0]?.url).toBe(
			"https://opencode.ai/inference/go/openai/v1/embeddings"
		);
		expect(requests[0]?.headers.Authorization).toBe(`Bearer ${OPENCODE_KEY}`);
		expect(requests[0]?.body).toEqual({
			model: "gemini-embedding-2",
			input: ["task: search result | query: Pixel Art"],
			dimensions: EMBEDDING_DIMENSIONS,
		});
	});

	it("uses the configured base URL", async () => {
		testEnv.OPENCODE_API_KEY = OPENCODE_KEY;
		testEnv.OPENCODE_BASE_URL = "https://gateway.example/v1/";
		const requests = fakeOpenCode(vectorsAnswer);

		await embedBatch(["one"]);

		expect(requests[0]?.url).toBe("https://gateway.example/v1/embeddings");
	});

	it("puts the vectors of a batch in the order of the texts", async () => {
		testEnv.OPENCODE_API_KEY = OPENCODE_KEY;
		const requests = fakeOpenCode(vectorsAnswer);
		const texts = Array.from(
			{ length: 130 },
			(_value, index) => `text ${index}`
		);

		const vectors = await embedBatch(texts);

		expect(providerEmbedMany).not.toHaveBeenCalled();
		expect(requests.map((request) => request.body.input.length)).toEqual([
			100, 30,
		]);
		expect(vectors).toHaveLength(130);
		expect(vectors[0]).toEqual(vectorOf(0));
		expect(vectors[99]).toEqual(vectorOf(99));
		expect(vectors[100]).toEqual(vectorOf(0));
		expect(vectors[129]).toEqual(vectorOf(29));
	});

	it("refuses an answer with vectors of another length", async () => {
		testEnv.OPENCODE_API_KEY = OPENCODE_KEY;
		fakeOpenCode(() =>
			Response.json({ data: [{ index: 0, embedding: [0.1, 0.2] }] })
		);

		await expect(embedBatch(["one"])).rejects.toThrow(
			"Embedding answer does not match the request"
		);
	});

	it("fails a query at the first refusal and keeps the key out of the error", async () => {
		testEnv.OPENCODE_API_KEY = OPENCODE_KEY;
		const requests = fakeOpenCode(
			() => new Response(`limit reached for ${OPENCODE_KEY}`, { status: 429 })
		);

		const failure = await embedWithCache("pixel art").catch(
			(error: Error) => error
		);

		expect(requests).toHaveLength(1);
		expect(failure).toBeInstanceOf(Error);
		expect((failure as Error).message).toBe(
			"Embedding request failed with status 429"
		);
		expect(setCachedQueryEmbedding).not.toHaveBeenCalled();
	});

	it("does not try a batch again when the key is refused", async () => {
		testEnv.OPENCODE_API_KEY = OPENCODE_KEY;
		const requests = fakeOpenCode(() => new Response("no", { status: 401 }));

		await expect(embedBatch(["one"])).rejects.toThrow(
			"Embedding request failed with status 401"
		);
		expect(requests).toHaveLength(1);
	});

	it("tries a batch again after a busy answer", async () => {
		testEnv.OPENCODE_API_KEY = OPENCODE_KEY;
		let calls = 0;
		const requests = fakeOpenCode((request) => {
			calls++;
			return calls === 1
				? new Response("busy", { status: 503 })
				: vectorsAnswer(request);
		});

		const vectors = await embedBatch(["one"]);

		expect(requests).toHaveLength(2);
		expect(vectors).toEqual([vectorOf(0)]);
	});
});
