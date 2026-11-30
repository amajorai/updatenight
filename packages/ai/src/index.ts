export type { ChatCitation } from "./chat.ts";
export { chat, chatWithCatalog } from "./chat.ts";
export type { QueryOptions, QueryUsage } from "./claude-query.ts";
export {
	CLAUDE_MODEL_ID,
	CLAUDE_TRIAGE_MODEL_ID,
	ClaudeAuthError,
	ClaudeBillingError,
	ClaudeLimitError,
	claudeAccountCount,
	claudeCapacity,
	claudeLoginAvailable,
	parseJsonAnswer,
	queryObject,
	queryText,
} from "./claude-query.ts";
export type {
	CachedEmbedding,
	EmbeddingProvider,
	EmbedWithCacheOptions,
} from "./embed.ts";
export {
	chunkText,
	documentEmbeddingText,
	EMBEDDING_DIMENSIONS,
	embed,
	embedBatch,
	embeddingProvider,
	embedEntry,
	embedWithCache,
	queryEmbeddingText,
} from "./embed.ts";
export type { CatalogDraft, ClassifiedDraft, NewsDraft } from "./extract.ts";
export {
	classifyAndExtractUrl,
	extractEntriesFromText,
	extractEntryFromUrl,
	processEntryById,
	processNewsById,
	resolveBrandId,
} from "./extract.ts";
export {
	capturePageImages,
	extractReadmeImages,
	isR2Configured,
	uploadToR2,
} from "./images.ts";
export type { SemanticSearchOptions, SemanticSearchResult } from "./search.ts";
export { semanticSearch } from "./search.ts";
