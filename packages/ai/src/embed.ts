import { createOpenAI } from "@ai-sdk/openai";
import { env } from "@updatenight/env/server";
import { embed as aiEmbed, embedMany } from "ai";

function getEmbeddingModel() {
	const openai = createOpenAI({ apiKey: env.OPENAI_KEY ?? env.ANTHROPIC_KEY });
	// biome-ignore lint/suspicious/noExplicitAny: @ai-sdk/openai@1 returns EmbeddingModelV1, cast until upgrade
	return openai.embedding(env.EMBEDDING_MODEL) as any;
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
