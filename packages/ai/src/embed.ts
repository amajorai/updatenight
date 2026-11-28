import { createGoogleGenerativeAI } from "@ai-sdk/google";
import { env } from "@updatenight/env/server";
import { embed as aiEmbed, embedMany } from "ai";

const CHUNK_SIZE = 1000;
const CHUNK_OVERLAP = 200;
const RE_PARAGRAPHS = /\n\n+/;
const RE_SENTENCES = /(?<=[.!?])\s+/;
const RE_CRLF = /\r\n/g;
const RE_WHITESPACE = /\s+/g;
const RE_PROMPT_TASK_MODEL = /^gemini-embedding-2/;

/**
 * Length of every stored vector. It must equal the width of the vector
 * columns in packages/db/src/pg.ts. Gemini embedding models answer with 3072
 * numbers by default, so each request asks for this length.
 */
export const EMBEDDING_DIMENSIONS = 768;

/** OpenAI style endpoint of the OpenCode Go plan. */
const OPENCODE_DEFAULT_BASE_URL = "https://opencode.ai/inference/go/openai/v1";

/** Most texts that one batch request to the provider may carry. */
const MAX_BATCH = 100;

/** Longest wait for one answer of the OpenCode embeddings endpoint. */
const OPENCODE_TIMEOUT_MS = 30_000;
/** Tries of one document batch when OpenCode answers 429 or a 5xx status. */
const OPENCODE_BATCH_ATTEMPTS = 3;
const OPENCODE_RETRY_BASE_MS = 1000;
const RE_TRAILING_SLASHES = /\/+$/;

export type EmbeddingProvider = "opencode" | "google";

function isSet(value: string | undefined): value is string {
	return typeof value === "string" && value.trim() !== "";
}

/**
 * Which provider embeds. An OpenCode key comes first: its plan pays for the
 * embeddings. Without it the Google key is used. The model is the same on
 * both, so the vectors of one can be compared with the vectors of the other.
 */
export function embeddingProvider(
	source: { OPENCODE_API_KEY?: string } = env
): EmbeddingProvider {
	return isSet(source.OPENCODE_API_KEY) ? "opencode" : "google";
}

function getEmbeddingModel() {
	const google = createGoogleGenerativeAI({
		apiKey: env.GOOGLE_GENERATIVE_AI_API_KEY,
	});
	return google.textEmbeddingModel(env.EMBEDDING_MODEL);
}

function embeddingOptions() {
	return { google: { outputDimensionality: EMBEDDING_DIMENSIONS } };
}

function wait(ms: number): Promise<void> {
	return new Promise((resolve) => setTimeout(resolve, ms));
}

function readOpenCodeVectors(payload: unknown, expected: number): number[][] {
	const data = (payload as { data?: unknown } | null)?.data;
	if (!Array.isArray(data) || data.length !== expected) {
		throw new Error("Embedding answer does not match the request");
	}
	const vectors: number[][] = new Array(expected);
	for (const [position, item] of data.entries()) {
		const { embedding, index } = item as {
			embedding?: unknown;
			index?: unknown;
		};
		const slot = typeof index === "number" ? index : position;
		if (
			!Array.isArray(embedding) ||
			embedding.length !== EMBEDDING_DIMENSIONS ||
			slot < 0 ||
			slot >= expected ||
			vectors[slot]
		) {
			throw new Error("Embedding answer does not match the request");
		}
		vectors[slot] = embedding as number[];
	}
	return vectors;
}

/**
 * One request to the OpenAI style embeddings endpoint of OpenCode. The error
 * of a failed request names the status only: never the key or the answer.
 */
async function embedWithOpenCode(
	texts: string[],
	attempts: number
): Promise<number[][]> {
	const base = (env.OPENCODE_BASE_URL ?? OPENCODE_DEFAULT_BASE_URL).replace(
		RE_TRAILING_SLASHES,
		""
	);
	let status = 0;
	for (let attempt = 1; attempt <= attempts; attempt++) {
		const response = await fetch(`${base}/embeddings`, {
			method: "POST",
			headers: {
				Authorization: `Bearer ${env.OPENCODE_API_KEY}`,
				"Content-Type": "application/json",
			},
			body: JSON.stringify({
				model: env.EMBEDDING_MODEL,
				input: texts,
				dimensions: EMBEDDING_DIMENSIONS,
			}),
			signal: AbortSignal.timeout(OPENCODE_TIMEOUT_MS),
		});
		if (response.ok) {
			return readOpenCodeVectors(await response.json(), texts.length);
		}
		status = response.status;
		const retry = status === 429 || status >= 500;
		if (!retry || attempt === attempts) {
			break;
		}
		await wait(OPENCODE_RETRY_BASE_MS * 2 ** (attempt - 1));
	}
	throw new Error(`Embedding request failed with status ${status}`);
}

/**
 * Gemini Embedding 2 has no task type field: the task is written into the
 * text. Older Google models take the text as it is.
 */
function usesPromptTasks(model: string): boolean {
	return RE_PROMPT_TASK_MODEL.test(model);
}

/** The text sent to the provider for a search query. */
export function queryEmbeddingText(
	query: string,
	model: string = env.EMBEDDING_MODEL
): string {
	return usesPromptTasks(model)
		? `task: search result | query: ${query}`
		: query;
}

/** The text sent to the provider for one piece of a stored document. */
export function documentEmbeddingText(
	text: string,
	title: string | undefined,
	model: string = env.EMBEDDING_MODEL
): string {
	if (!usesPromptTasks(model)) {
		return text;
	}
	const cleanTitle = title?.replace(RE_WHITESPACE, " ").trim();
	return `title: ${cleanTitle || "none"} | text: ${text}`;
}

function hardSplit(text: string, chunkSize: number, overlap: number): string[] {
	const parts: string[] = [];
	let pos = 0;
	while (pos < text.length) {
		parts.push(text.slice(pos, pos + chunkSize).trim());
		pos += chunkSize - overlap;
	}
	return parts;
}

function splitParagraph(
	para: string,
	chunkSize: number,
	overlap: number
): string[] {
	const sentences = para.split(RE_SENTENCES);
	const parts: string[] = [];
	let buf = "";
	for (const sentence of sentences) {
		const candidate = buf ? `${buf} ${sentence}` : sentence;
		if (candidate.length <= chunkSize) {
			buf = candidate;
		} else {
			if (buf) {
				parts.push(buf.trim());
			}
			if (sentence.length > chunkSize) {
				for (const piece of hardSplit(sentence, chunkSize, overlap)) {
					parts.push(piece);
				}
				buf = "";
			} else {
				buf = sentence;
			}
		}
	}
	if (buf) {
		parts.push(buf.trim());
	}
	return parts;
}

function addOverlap(chunks: string[], overlap: number): string[] {
	if (overlap <= 0 || chunks.length <= 1) {
		return chunks;
	}
	const result: string[] = [chunks[0]];
	for (let i = 1; i < chunks.length; i++) {
		const tail = chunks[i - 1].slice(-overlap);
		result.push(`${tail}\n\n${chunks[i]}`);
	}
	return result;
}

function accumulateParagraphs(
	paragraphs: string[],
	chunkSize: number,
	overlap: number
): string[] {
	const chunks: string[] = [];
	let current = "";
	for (const para of paragraphs) {
		const candidate = current ? `${current}\n\n${para}` : para;
		if (candidate.length <= chunkSize) {
			current = candidate;
			continue;
		}
		if (current) {
			chunks.push(current.trim());
		}
		if (para.length > chunkSize) {
			const parts = splitParagraph(para, chunkSize, overlap);
			const last = parts.pop();
			for (const part of parts) {
				chunks.push(part);
			}
			current = last ?? "";
		} else {
			current = para;
		}
	}
	if (current) {
		chunks.push(current.trim());
	}
	return chunks;
}

export function chunkText(
	text: string,
	chunkSize = CHUNK_SIZE,
	overlap = CHUNK_OVERLAP
): string[] {
	const normalized = text.replace(RE_CRLF, "\n").trim();
	if (!normalized) {
		return [];
	}
	if (normalized.length <= chunkSize) {
		return [normalized];
	}
	const paragraphs = normalized.split(RE_PARAGRAPHS);
	const chunks = accumulateParagraphs(paragraphs, chunkSize, overlap);
	return addOverlap(chunks, overlap);
}

export async function embed(text: string): Promise<number[]> {
	if (embeddingProvider() === "opencode") {
		// A search waits for this answer, so there is one try: a failure makes
		// the search answer by keyword at once.
		const [vector] = await embedWithOpenCode([text], 1);
		return vector;
	}
	const { embedding } = await aiEmbed({
		model: getEmbeddingModel(),
		value: text,
		providerOptions: embeddingOptions(),
	});
	return embedding;
}

export async function embedBatch(texts: string[]): Promise<number[][]> {
	const vectors: number[][] = [];
	const viaOpenCode = embeddingProvider() === "opencode";
	for (let start = 0; start < texts.length; start += MAX_BATCH) {
		const values = texts.slice(start, start + MAX_BATCH);
		if (viaOpenCode) {
			for (const embedding of await embedWithOpenCode(
				values,
				OPENCODE_BATCH_ATTEMPTS
			)) {
				vectors.push(embedding);
			}
			continue;
		}
		const { embeddings } = await embedMany({
			model: getEmbeddingModel(),
			values,
			providerOptions: embeddingOptions(),
		});
		for (const embedding of embeddings) {
			vectors.push(embedding);
		}
	}
	return vectors;
}

export interface CachedEmbedding {
	/** True when the vector came from the cache and no provider was called. */
	cacheHit: boolean;
	embedding: number[];
}

export interface EmbedWithCacheOptions {
	/**
	 * Runs before the embedding provider is called and never on a cache hit.
	 * A caller that budgets provider calls reserves one here; when this throws,
	 * the provider is not called and the error reaches the caller.
	 */
	beforeProviderCall?: () => Promise<void> | void;
}

export async function embedWithCache(
	text: string,
	options: EmbedWithCacheOptions = {}
): Promise<CachedEmbedding> {
	const model = env.EMBEDDING_MODEL;
	const normalized = text.toLowerCase().trim().replace(/\s+/g, " ");
	const cacheKey = `${normalized}:${model}`;

	const { getCachedQueryEmbedding, setCachedQueryEmbedding } = await import(
		"@updatenight/db"
	);

	const cached = await getCachedQueryEmbedding(cacheKey).catch(() => null);
	if (cached) {
		return { embedding: cached, cacheHit: true };
	}

	await options.beforeProviderCall?.();
	const vec = await embed(queryEmbeddingText(text, model));
	await setCachedQueryEmbedding(cacheKey, normalized, vec, model).catch(() => {
		// cache write failure is non-fatal
	});
	return { embedding: vec, cacheHit: false };
}

export async function embedEntry(entry: {
	_id: string;
	kind: string;
	name: string;
	tagline?: string;
	description?: string;
	installSnippet?: string;
	componentLibrarySlug?: string;
	componentSlug?: string;
	body?: {
		overview?: string;
		useCases?: string;
		keyFeatures?: string[];
		limitations?: string;
		gettingStarted?: string;
	};
}): Promise<void> {
	const { upsertChunks } = await import("@updatenight/db");
	const model = env.EMBEDDING_MODEL;

	const parts: string[] = [entry.name];
	if (entry.tagline) {
		parts.push(entry.tagline);
	}
	if (entry.description) {
		parts.push(entry.description);
	}
	if (entry.body?.overview) {
		parts.push(entry.body.overview);
	}
	if (entry.body?.useCases) {
		parts.push(entry.body.useCases);
	}
	if (entry.body?.keyFeatures?.length) {
		parts.push(entry.body.keyFeatures.join("\n"));
	}
	if (entry.body?.limitations) {
		parts.push(entry.body.limitations);
	}
	if (entry.body?.gettingStarted) {
		parts.push(entry.body.gettingStarted);
	}
	if (entry.installSnippet) {
		parts.push(entry.installSnippet);
	}
	if (entry.componentLibrarySlug) {
		parts.push(`Component library: ${entry.componentLibrarySlug}`);
	}
	if (entry.componentSlug) {
		parts.push(`Component: ${entry.componentSlug}`);
	}

	const fullText = parts.join("\n\n");
	const chunks = chunkText(fullText);
	if (chunks.length === 0) {
		return;
	}

	const vecs = await embedBatch(
		chunks.map((chunk) => documentEmbeddingText(chunk, entry.name, model))
	);
	await upsertChunks({
		entryId: entry._id,
		kind: entry.kind,
		vecs,
		model,
	});
}
