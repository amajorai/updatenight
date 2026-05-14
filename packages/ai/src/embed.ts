import { createGoogleGenerativeAI } from "@ai-sdk/google";
import { env } from "@updatenight/env/server";
import { embed as aiEmbed, embedMany } from "ai";

function getEmbeddingModel() {
	const google = createGoogleGenerativeAI({
		apiKey: env.GOOGLE_GENERATIVE_AI_API_KEY,
	});
	return google.textEmbeddingModel(env.EMBEDDING_MODEL);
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

export async function embedWithCache(text: string): Promise<number[]> {
	const model = env.EMBEDDING_MODEL;
	const normalized = text.toLowerCase().trim().replace(/\s+/g, " ");
	const cacheKey = `${normalized}:${model}`;

	const { getCachedQueryEmbedding, setCachedQueryEmbedding } = await import(
		"@updatenight/db"
	);

	const cached = await getCachedQueryEmbedding(cacheKey).catch(() => null);
	if (cached) {
		return cached;
	}

	const vec = await embed(text);
	await setCachedQueryEmbedding(cacheKey, normalized, vec, model).catch(() => {
		// cache write failure is non-fatal
	});
	return vec;
}
