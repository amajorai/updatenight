import { createGoogleGenerativeAI } from "@ai-sdk/google";
import { env } from "@updatenight/env/server";
import { embed as aiEmbed, embedMany } from "ai";

const CHUNK_SIZE = 1000;
const CHUNK_OVERLAP = 200;
const RE_PARAGRAPHS = /\n\n+/;
const RE_SENTENCES = /(?<=[.!?])\s+/;
const RE_CRLF = /\r\n/g;

function getEmbeddingModel() {
	const google = createGoogleGenerativeAI({
		apiKey: env.GOOGLE_GENERATIVE_AI_API_KEY,
	});
	return google.textEmbeddingModel(env.EMBEDDING_MODEL);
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
	const { embedding } = await aiEmbed({
		model: getEmbeddingModel(),
		value: text,
	});
	return embedding;
}

export async function embedBatch(texts: string[]): Promise<number[][]> {
	const { embeddings } = await embedMany({
		model: getEmbeddingModel(),
		values: texts,
	});
	return embeddings;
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
	const vec = await embed(text);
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

	const vecs = await embedBatch(chunks);
	await upsertChunks({
		entryId: entry._id,
		kind: entry.kind,
		vecs,
		model,
	});
}
