import type { queryObject } from "@updatenight/ai";
import { assertClaudeLogin } from "./claude-login.ts";
import {
	type ContentDeps,
	fetchSourceContent,
	type SourceContent,
} from "./content.ts";
import type { CoverServices } from "./covers.ts";
import type { NewsImageDeps } from "./news-image.ts";

// biome-ignore lint/suspicious/noExplicitAny: mongoose models are loaded lazily
type Model = any;

export interface PipelineModels {
	Entry: Model;
	News: Model;
	RawSource: Model;
	ScrapeJob: Model;
}

export interface PipelineAi {
	extractModel: string;
	/** Seconds-precision time when the pool can run again, for a limit error. */
	limitRetryAt: (error: unknown) => Date | null;
	queryObject: typeof queryObject;
	/** Throws when this machine has no Claude subscription login. */
	requireLogin: () => void;
	triageModel: string;
}

export interface WrittenEntry {
	_id: unknown;
	categories: string[];
	description: string;
	kind: string;
	name: string;
	tagline: string;
	tags: string[];
}

export interface PipelineDeps {
	ai: PipelineAi;
	assertPublicUrl: (url: string) => Promise<unknown>;
	connect: () => Promise<unknown>;
	/**
	 * Cover rules and R2 uploads (covers stage, new entries of extract).
	 * Missing where R2 is not configured; extract then keeps a pending cover.
	 */
	covers?: CoverServices;
	fetchContent: (url: string) => Promise<SourceContent>;
	log: (line: string) => void;
	models: PipelineModels;
	/**
	 * Fetch and storage for the picture of a news item. Unset when image
	 * storage is not configured: the news stage then writes news without one.
	 */
	newsImages?: NewsImageDeps;
	now: () => Date;
	/**
	 * Called after an entry is created or upgraded. The seam for search
	 * indexing; the bulk pipeline itself makes no embedding calls.
	 */
	onEntryWritten?: (entry: WrittenEntry) => Promise<void>;
	resolveBrandId: (
		brand: { brandName?: string; brandWebsite?: string },
		repoUrl?: string
	) => Promise<string | undefined>;
}

/** Real dependencies: local database, Claude pool, hardened fetch. */
export async function loadPipelineDeps(
	overrides: Partial<PipelineDeps> = {}
): Promise<PipelineDeps> {
	const db = await import("@updatenight/db");
	const ai = await import("@updatenight/ai");
	const { env } = await import("@updatenight/env/server");
	const { assertPublicHttpsUrl } = await import("../component-libraries.ts");
	const { createCoverServices } = await import("./covers.ts");
	const contentDeps: ContentDeps = { githubToken: env.GITHUB_TOKEN };
	const { loadNewsImageDeps } = await import("./news-image.ts");
	const newsImages = await loadNewsImageDeps().catch(() => undefined);
	const fetchContent = (url: string) => fetchSourceContent(url, contentDeps);
	const log = (line: string) => console.log(line);
	const covers = ai.isR2Configured()
		? createCoverServices({
				fetchContent,
				isR2Configured: ai.isR2Configured,
				uploadToR2: ai.uploadToR2,
				log,
			})
		: undefined;
	return {
		newsImages,
		connect: db.connectMongo,
		models: {
			Entry: db.Entry,
			News: db.News,
			RawSource: db.RawSource,
			ScrapeJob: db.ScrapeJob,
		},
		ai: {
			queryObject: ai.queryObject,
			triageModel: ai.CLAUDE_TRIAGE_MODEL_ID,
			extractModel: ai.CLAUDE_MODEL_ID,
			limitRetryAt: (error) =>
				error instanceof ai.ClaudeLimitError ? error.retryAt : null,
			requireLogin: () => assertClaudeLogin(),
		},
		fetchContent,
		covers,
		assertPublicUrl: assertPublicHttpsUrl,
		resolveBrandId: ai.resolveBrandId,
		log,
		now: () => new Date(),
		...overrides,
	};
}

/** Thrown by a stage that stopped because every account is at its limit. */
export class StageLimitError extends Error {
	readonly retryAt: Date;

	constructor(stage: string, retryAt: Date) {
		super(
			`Stage ${stage} stopped: every Claude subscription account is at its limit. Run it again after ${retryAt.toISOString()}.`
		);
		this.name = "StageLimitError";
		this.retryAt = retryAt;
	}
}

export const MAX_ATTEMPTS = 3;

export function errorText(error: unknown): string {
	const message = error instanceof Error ? error.message : String(error);
	return message.slice(0, 500);
}
