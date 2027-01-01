import type { queryObject } from "@updatenight/ai";
import type { MakerLinker } from "../makers/maker-link.ts";
import type { OutletLinker } from "../outlets/outlet-link.ts";
import { assertAiLogin } from "./claude-login.ts";
import {
	type ContentDeps,
	fetchSourceContent,
	type SourceContent,
} from "./content.ts";
import type { CoverServices } from "./covers.ts";
import type { NewsImageDeps } from "./news-image.ts";

// biome-ignore lint/suspicious/noExplicitAny: mongoose models are loaded lazily
export type Model = any;

export interface PipelineModels {
	Entry: Model;
	News: Model;
	RawSource: Model;
	ScrapeJob: Model;
}

export interface PipelineAi {
	extractModel: string;
	/** When the AI backend can run again, for a limit error; else null. */
	limitRetryAt: (error: unknown) => Date | null;
	queryObject: typeof queryObject;
	/**
	 * Throws when the selected AI backend needs a login this machine lacks:
	 * a Claude subscription login. The OpenCode backend needs none.
	 */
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
	/**
	 * The entry a new one would repeat (findDuplicateEntry of the database
	 * package). Unset in tests: extract then relies on its own URL index.
	 */
	findDuplicateEntry?: (
		fields: Record<string, unknown>
	) => Promise<{ _id: unknown } | null>;
	log: (line: string) => void;
	/**
	 * Finds or makes the publisher profile of a tool's maker, for a tool the
	 * AI named no publisher for. Unset in tests: such a tool is then written
	 * without one, and the maker sweep links it later.
	 */
	makers?: MakerLinker;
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
	/**
	 * Finds or makes the publisher profile of a story's outlet. Unset in
	 * tests: the news stage then writes news without an outlet.
	 */
	outlets?: OutletLinker;
	resolveBrandId: (
		brand: { brandName?: string; brandWebsite?: string },
		repoUrl?: string
	) => Promise<string | undefined>;
}

/** Real dependencies: local database, the AI backend, hardened fetch. */
export async function loadPipelineDeps(
	overrides: Partial<PipelineDeps> = {}
): Promise<PipelineDeps> {
	const db = await import("@updatenight/db");
	const ai = await import("@updatenight/ai");
	// A wrong AI_BACKEND setting stops the run here, before any stage.
	const backend = ai.resolveAiBackend();
	const { env } = await import("@updatenight/env/server");
	const { assertPublicHttpsUrl } = await import("../component-libraries.ts");
	const { createCoverServices } = await import("./covers.ts");
	// Public repositories only: the answers reach the model.
	const contentDeps: ContentDeps = { githubToken: env.GITHUB_PUBLIC_TOKEN };
	const { loadNewsImageDeps } = await import("./news-image.ts");
	const newsImages = await loadNewsImageDeps().catch(() => undefined);
	const fetchContent = (url: string) => fetchSourceContent(url, contentDeps);
	const log = (line: string) => console.log(line);
	// One book of publishers for both, so a maker made for a tool is the
	// outlet a story of the same address finds, and the other way around.
	const { loadPublisherLinkers } = await import("../makers/maker-link.ts");
	const linkers = await loadPublisherLinkers(log).catch(() => undefined);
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
		makers: linkers?.makers,
		outlets: linkers?.outlets,
		connect: db.connectMongo,
		models: {
			Entry: db.Entry,
			News: db.News,
			RawSource: db.RawSource,
			ScrapeJob: db.ScrapeJob,
		},
		ai: {
			queryObject: ai.queryObject,
			// The model that really answers, stored with each result.
			triageModel:
				backend.kind === "opencode" ? backend.model : ai.CLAUDE_TRIAGE_MODEL_ID,
			extractModel:
				backend.kind === "opencode" ? backend.model : ai.CLAUDE_MODEL_ID,
			limitRetryAt: ai.aiLimitRetryAt,
			requireLogin: () => assertAiLogin(backend.kind),
		},
		fetchContent,
		covers,
		assertPublicUrl: assertPublicHttpsUrl,
		findDuplicateEntry: (fields) => db.findDuplicateEntry(fields),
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
			`Stage ${stage} stopped: the AI backend is at its limit (every Claude subscription account, or the OpenCode plan). Run it again after ${retryAt.toISOString()}.`
		);
		this.name = "StageLimitError";
		this.retryAt = retryAt;
	}
}

export const MAX_ATTEMPTS = 3;

/** The real dependencies, connected. A dry run makes no indexes either. */
export async function connectPipeline(dryRun = false): Promise<PipelineDeps> {
	if (dryRun) {
		const { leaveIndexesAlone } = await import("@updatenight/db");
		leaveIndexesAlone();
	}
	const deps = await loadPipelineDeps();
	await deps.connect();
	return deps;
}
