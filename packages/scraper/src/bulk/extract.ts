import { CATALOG_ENTRY_KINDS } from "@updatenight/types/entry";
import { z } from "zod";
import { canonicalizeUrl } from "./canonical-url.ts";
import type { SourceContent } from "./content.ts";
import { coverNewEntry } from "./covers.ts";
import { asWebsite } from "./covers-rules.ts";
import { errorText, type PipelineDeps, StageLimitError } from "./deps.ts";
import { EntryIndex } from "./entry-index.ts";
import {
	buildExtractPrompt,
	cleanModelUrl,
	decideEntryStatus,
	extractSystemPrompt,
	slugify,
	sortCategoriesAndTags,
	stripDashes,
} from "./extract-rules.ts";
import { recordFailure, startStageJob, waitingFor } from "./job.ts";
import { runPool } from "./run-pool.ts";
import type { SharePayload } from "./shares.ts";
import {
	DEFAULT_CONCURRENCY,
	kindFilter,
	type StageOptions,
	type StageResult,
} from "./triage.ts";
import type { TriageKind } from "./triage-rules.ts";

const EXTRACT_TIMEOUT_MS = 240_000;
const MIN_CONTEXT_CHARS = 20;
const URL_TEXT_RE = /https?:\/\/\S+/g;

const text = (max: number) =>
	z
		.string()
		.transform((value) => value.trim().slice(0, max))
		.optional()
		.catch(undefined);

export const ExtractAnswerSchema = z.object({
	verdict: z.enum(["entry", "news", "dead"]).catch("entry"),
	kind: z.enum(CATALOG_ENTRY_KINDS).optional().catch(undefined),
	kindCorrection: text(300),
	name: text(120),
	tagline: text(200),
	description: text(1500),
	homepageUrl: text(2048),
	repoUrl: text(2048),
	docsUrl: text(2048),
	installSnippet: text(500),
	pricing: z
		.enum(["free", "freemium", "paid", "open-source", "unknown"])
		.catch("unknown"),
	pricingNotes: text(300),
	priceEstimate: text(100),
	brandName: text(100),
	brandWebsite: text(200),
	categories: z.array(z.string()).catch([]),
	tags: z.array(z.string()).catch([]),
	body: z
		.object({
			overview: z.string().catch(""),
			useCases: z.string().catch(""),
			keyFeatures: z.array(z.string()).catch([]),
			limitations: z.string().catch(""),
			gettingStarted: z.string().catch(""),
		})
		.optional()
		.catch(undefined),
	confidence: z.coerce.number().min(0).max(1).catch(0),
});

export type ExtractAnswer = z.infer<typeof ExtractAnswerSchema>;

// biome-ignore lint/suspicious/noExplicitAny: lean mongoose rows
type Row = any;

function slugSuffix(value: string): string {
	let hash = 5381;
	for (let i = 0; i < value.length; i++) {
		hash = (hash * 33 + value.charCodeAt(i)) % 2_147_483_647;
	}
	return hash.toString(36).slice(0, 6);
}

function isDuplicateKey(error: unknown): boolean {
	return (error as { code?: number } | null)?.code === 11_000;
}

function hasSharedContext(row: Row): boolean {
	const payload = (row.rawPayload ?? {}) as Partial<SharePayload>;
	if (payload.embeds?.some((embed) => embed.title || embed.description)) {
		return true;
	}
	const message = (payload.text ?? row.rawText ?? "")
		.replace(URL_TEXT_RE, "")
		.trim();
	return message.length >= MIN_CONTEXT_CHARS;
}

async function publicUrl(
	deps: PipelineDeps,
	value: string | undefined
): Promise<string | undefined> {
	const canonical = cleanModelUrl(value);
	if (!canonical) {
		return;
	}
	try {
		await deps.assertPublicUrl(canonical);
		return canonical;
	} catch {
		return;
	}
}

function cleanBody(body: ExtractAnswer["body"]) {
	if (!body?.overview.trim()) {
		return;
	}
	return {
		overview: stripDashes(body.overview.trim()),
		useCases: stripDashes(body.useCases.trim()),
		keyFeatures: body.keyFeatures
			.map((feature) => stripDashes(feature.trim()))
			.filter(Boolean)
			.slice(0, 7),
		limitations: stripDashes(body.limitations.trim()),
		gettingStarted: stripDashes(body.gettingStarted.trim()),
	};
}

export interface BuiltEntry {
	fields: Record<string, unknown>;
	homepageUrl: string;
	repoUrl?: string;
}

/**
 * Turns a validated model answer into Entry fields: URLs checked public,
 * categories from the taxonomy, dashes replaced, status by the publish rule.
 */
export async function buildEntryFields(
	deps: PipelineDeps,
	row: Row,
	answer: ExtractAnswer,
	content: SourceContent,
	triageKind: TriageKind
): Promise<BuiltEntry | null> {
	const name = answer.name ? stripDashes(answer.name) : "";
	if (!name) {
		return null;
	}
	const githubUrl = content.github
		? (canonicalizeUrl(content.github.htmlUrl) ?? undefined)
		: undefined;
	const repoUrl = githubUrl ?? (await publicUrl(deps, answer.repoUrl));
	// The homepage is the project's own website: the model's answer when it
	// is a real site, else the repo's `homepage` field; the repo stays in
	// repoUrl. Only without a website does the repo stand in as homepage.
	const answerHomepage = await publicUrl(deps, answer.homepageUrl);
	const repoHomepage = asWebsite(content.github?.homepage)
		? await publicUrl(deps, content.github?.homepage)
		: undefined;
	const homepageUrl =
		(asWebsite(answerHomepage) ? answerHomepage : undefined) ??
		repoHomepage ??
		answerHomepage ??
		repoUrl ??
		row.url;
	const docsUrl = await publicUrl(deps, answer.docsUrl);
	const { categories, tags } = sortCategoriesAndTags(
		answer.categories,
		answer.tags
	);
	const tagline = answer.tagline ? stripDashes(answer.tagline) : "";
	const description = answer.description ? stripDashes(answer.description) : "";
	const pageRead = content.state === "ok";
	const status = pageRead
		? decideEntryStatus({
				name,
				tagline,
				description,
				categories,
				confidence: answer.confidence,
			})
		: "draft";
	const kind = answer.kind ?? triageKind;
	const brandId = await deps
		.resolveBrandId(
			{ brandName: answer.brandName, brandWebsite: answer.brandWebsite },
			repoUrl
		)
		.catch(() => undefined);
	const payload = (row.rawPayload ?? {}) as Partial<SharePayload>;
	const now = deps.now();
	const fields = compact({
		kind,
		name,
		tagline,
		description,
		homepageUrl,
		repoUrl,
		docsUrl,
		pricing: answer.pricing,
		categories,
		tags,
		status,
		source: { kind: row.kind, ref: payload.messageId ?? row.ref },
		aiProcessed: true,
		aiModel: deps.ai.extractModel,
		aiProcessedAt: now,
		...optionalFields(answer, content),
		brandId,
		publishedAt: status === "published" ? now : undefined,
		sharedAt: row.sourceDate ? new Date(row.sourceDate) : undefined,
		componentSlug: kind === "component" ? slugify(name) : undefined,
	});
	return { fields, homepageUrl, repoUrl };
}

/** Drops keys whose value is undefined or an empty string. */
function compact(record: Record<string, unknown>): Record<string, unknown> {
	return Object.fromEntries(
		Object.entries(record).filter(
			([, value]) => value !== undefined && value !== ""
		)
	);
}

function optionalFields(
	answer: ExtractAnswer,
	content: SourceContent
): Record<string, unknown> {
	return {
		installSnippet: answer.installSnippet,
		pricingNotes: answer.pricingNotes
			? stripDashes(answer.pricingNotes)
			: undefined,
		priceEstimate: answer.priceEstimate,
		body: cleanBody(answer.body),
		...pendingCover(content),
	};
}

/**
 * The cover a new entry starts with: the page's og:image or the GitHub
 * card, marked pending. The covers rules replace it right after the entry
 * is written where R2 is configured, and the covers stage does otherwise.
 */
function pendingCover(content: SourceContent): Record<string, unknown> {
	const image = content.image?.startsWith("https://")
		? content.image
		: undefined;
	if (!image) {
		return {};
	}
	return { ogImage: image, screenshots: [image], coverSource: "pending" };
}

async function createEntry(
	deps: PipelineDeps,
	fields: Record<string, unknown>
): Promise<Row> {
	const { Entry } = deps.models;
	const base = slugify(String(fields.name)) || "entry";
	const candidates = [
		base,
		`${base}-${slugSuffix(String(fields.homepageUrl))}`,
		`${base}-${slugSuffix(`${fields.homepageUrl}${Date.now()}`)}`,
	];
	let lastError: unknown;
	for (const slug of candidates) {
		try {
			return await Entry.create({
				...fields,
				slug,
				...(fields.kind === "component" ? { componentSlug: slug } : {}),
			});
		} catch (error) {
			if (!isDuplicateKey(error)) {
				throw error;
			}
			lastError = error;
		}
	}
	throw lastError;
}

async function upgradeEntry(
	deps: PipelineDeps,
	id: string,
	fields: Record<string, unknown>
): Promise<void> {
	const { Entry } = deps.models;
	const slug = slugify(String(fields.name));
	try {
		await Entry.updateOne(
			{ _id: id },
			{ $set: { ...fields, ...(slug ? { slug } : {}) } }
		);
	} catch (error) {
		if (!isDuplicateKey(error)) {
			throw error;
		}
		await Entry.updateOne({ _id: id }, { $set: fields });
	}
}

async function markSkipped(
	deps: PipelineDeps,
	row: Row,
	reason: string
): Promise<void> {
	await deps.models.RawSource.updateOne(
		{ _id: row._id },
		{
			$set: {
				"triage.type": "skip",
				"triage.skipReason": reason,
				processed: true,
				attempts: 0,
			},
			$unset: { lastError: "" },
		}
	);
}

async function markExtracted(
	deps: PipelineDeps,
	row: Row,
	entryId: string,
	kind: { kind: string; correction?: string }
): Promise<void> {
	await deps.models.RawSource.updateOne(
		{ _id: row._id },
		{
			$set: {
				entryId,
				processed: true,
				attempts: 0,
				"triage.kind": kind.kind,
				...(kind.correction
					? { "triage.kindCorrection": kind.correction }
					: {}),
			},
			$unset: { lastError: "" },
		}
	);
}

/** Calls the search indexing seam; a failure there never fails the item. */
async function notifyWritten(
	deps: PipelineDeps,
	entryId: string,
	fields: Record<string, unknown>
): Promise<void> {
	if (!deps.onEntryWritten) {
		return;
	}
	await deps
		.onEntryWritten({
			_id: entryId,
			kind: String(fields.kind),
			name: String(fields.name),
			tagline: String(fields.tagline ?? ""),
			description: String(fields.description ?? ""),
			categories: fields.categories as string[],
			tags: fields.tags as string[],
		})
		.catch((error) =>
			deps.log(`extract: onEntryWritten failed: ${errorText(error)}`)
		);
}

/** The extractor found an article: hand the row to the news stage. */
async function moveToNews(deps: PipelineDeps, row: Row): Promise<void> {
	await deps.models.RawSource.updateOne(
		{ _id: row._id },
		{
			$set: {
				"triage.type": "news",
				"triage.kindCorrection": "extract found an article, not a product",
				attempts: 0,
			},
			$unset: { "triage.kind": "", lastError: "" },
		}
	);
}

async function linkEntry(deps: PipelineDeps, row: Row, entryId: string) {
	await deps.models.RawSource.updateOne(
		{ _id: row._id },
		{
			$set: { entryId, processed: true, attempts: 0 },
			$unset: { lastError: "" },
		}
	);
}

export async function loadEntryIndex(deps: PipelineDeps): Promise<EntryIndex> {
	const entries = await deps.models.Entry.find({})
		.select({
			homepageUrl: 1,
			repoUrl: 1,
			aiProcessed: 1,
			status: 1,
			source: 1,
		})
		.lean();
	return EntryIndex.fromEntries(entries);
}

/**
 * Stage 3: one Claude call per catalog item on the stronger model, writing
 * a complete Entry, or linking the row to an entry that already exists.
 */
export async function runExtract(
	deps: PipelineDeps,
	options: StageOptions = {}
): Promise<StageResult> {
	deps.ai.requireLogin();
	await deps.connect();
	const { RawSource } = deps.models;
	const started = Date.now();
	let query = RawSource.find({
		...waitingFor("catalog"),
		...kindFilter(options.kinds),
	}).sort({ sourceDate: 1, _id: 1 });
	if (options.limit) {
		query = query.limit(options.limit);
	}
	const rows: Row[] = await query.lean();
	const index = await loadEntryIndex(deps);
	const stats: StageResult = {
		items: rows.length,
		calls: 0,
		written: 0,
		published: 0,
		drafts: 0,
		upgraded: 0,
		linked: 0,
		dead: 0,
		toNews: 0,
		kindCorrected: 0,
		deferred: 0,
		errors: 0,
		seconds: 0,
		callSeconds: 0,
	};
	const job = await startStageJob(
		deps,
		"extract",
		"bulk",
		rows.length,
		options.jobId
	);
	deps.log(`extract: ${rows.length} items`);

	const extractOne = async (row: Row) => {
		try {
			await extractItem(row);
		} catch (error) {
			if (deps.ai.limitRetryAt(error)) {
				throw error;
			}
			stats.errors++;
			const message = errorText(error);
			deps.log(`extract: failed ${row.url}: ${message}`);
			await recordFailure(
				deps,
				row._id,
				row.attempts ?? 0,
				`extract: ${message}`
			);
		}
	};

	const askModel = async (
		row: Row,
		content: SourceContent,
		triageKind: TriageKind
	): Promise<ExtractAnswer> => {
		const payload = (row.rawPayload ?? {}) as Partial<SharePayload>;
		const prompt = buildExtractPrompt({
			url: row.url,
			kindHint: triageKind,
			channel: payload.channelName,
			sharedText: payload.text ?? row.rawText,
			embeds: payload.embeds,
			content: content.text,
			pageUnreadable: content.state !== "ok",
		});
		const callStart = Date.now();
		stats.calls++;
		try {
			return (
				await deps.ai.queryObject(
					prompt,
					extractSystemPrompt(),
					ExtractAnswerSchema,
					EXTRACT_TIMEOUT_MS,
					{ model: deps.ai.extractModel }
				)
			).object;
		} finally {
			stats.callSeconds += (Date.now() - callStart) / 1000;
		}
	};

	// The model saw no product. Trust that only when it read the page: an
	// unreadable page (bot wall, timeout) is retried, never filed as dead.
	const handleDeadVerdict = async (row: Row, content: SourceContent) => {
		if (content.state !== "ok") {
			throw new Error(
				`page unreadable (${content.error ?? "unknown"}) and the shared context does not say what the product is`
			);
		}
		await markSkipped(deps, row, "dead link");
		stats.dead++;
	};

	const applyAnswer = async (
		row: Row,
		answer: ExtractAnswer,
		content: SourceContent,
		triageKind: TriageKind,
		knownUrls: Array<string | undefined>
	) => {
		if (answer.verdict === "dead") {
			await handleDeadVerdict(row, content);
			return;
		}
		if (answer.verdict === "news") {
			await moveToNews(deps, row);
			stats.toNews++;
			return;
		}
		const built = await buildEntryFields(
			deps,
			row,
			answer,
			content,
			triageKind
		);
		if (!built) {
			throw new Error("extract: answer had no product name");
		}
		if (built.fields.kind !== triageKind) {
			stats.kindCorrected++;
			deps.log(
				`extract: kind ${triageKind} -> ${String(built.fields.kind)} for ${row.url}: ${answer.kindCorrection ?? "no reason given"}`
			);
		}
		const match = index.find([built.homepageUrl, built.repoUrl, ...knownUrls]);
		if (match && !match.upgradable) {
			await linkEntry(deps, row, match.id);
			stats.linked++;
			return;
		}
		let entryId: string;
		if (match?.upgradable) {
			await upgradeEntry(deps, match.id, built.fields);
			entryId = match.id;
			stats.upgraded++;
		} else {
			const created = await createEntry(deps, built.fields);
			entryId = String(created._id);
		}
		index.add({
			_id: entryId,
			aiProcessed: true,
			homepageUrl: built.homepageUrl,
			repoUrl: built.repoUrl,
		});
		await markExtracted(deps, row, entryId, {
			kind: String(built.fields.kind),
			correction:
				built.fields.kind === triageKind
					? undefined
					: (answer.kindCorrection ?? "corrected by extract"),
		});
		stats.written++;
		const statusKey =
			built.fields.status === "published" ? "published" : "drafts";
		stats[statusKey] = (stats[statusKey] ?? 0) + 1;
		deps.log(
			`extract: ${String(built.fields.status)} ${String(built.fields.kind)} "${String(built.fields.name)}" [${(built.fields.categories as string[]).join(", ")}] from ${row.url}`
		);
		await notifyWritten(deps, entryId, built.fields);
		await coverNewEntry(deps, entryId);
	};

	const extractItem = async (row: Row) => {
		const triageKind = (row.triage?.kind ?? "tool") as TriageKind;
		const before = index.find([row.url]);
		if (before && !before.upgradable) {
			await linkEntry(deps, row, before.id);
			stats.linked++;
			return;
		}
		const content = await deps.fetchContent(row.url);
		if (content.state === "dead") {
			await markSkipped(deps, row, "dead link");
			stats.dead++;
			return;
		}
		const knownUrls = [
			row.url,
			content.url,
			content.github?.htmlUrl,
			content.github?.homepage,
		];
		const known = index.find(knownUrls);
		if (known && !known.upgradable) {
			await linkEntry(deps, row, known.id);
			stats.linked++;
			return;
		}
		if (content.state === "unreadable" && !hasSharedContext(row)) {
			stats.errors++;
			await recordFailure(
				deps,
				row._id,
				row.attempts ?? 0,
				`extract: page unreadable and no shared context (${content.error ?? "unknown"})`
			);
			return;
		}
		if (!index.reserve(knownUrls)) {
			stats.deferred++;
			return;
		}
		try {
			const answer = await askModel(row, content, triageKind);
			await applyAnswer(row, answer, content, triageKind, knownUrls);
		} finally {
			index.release(knownUrls);
			await job.progress(stats);
		}
	};

	try {
		await runPool(
			rows,
			options.concurrency ?? DEFAULT_CONCURRENCY,
			extractOne,
			(error) => deps.ai.limitRetryAt(error) !== null
		);
	} catch (error) {
		stats.seconds = (Date.now() - started) / 1000;
		const retryAt = deps.ai.limitRetryAt(error);
		await job.fail(error, retryAt ?? undefined);
		throw retryAt ? new StageLimitError("extract", retryAt) : error;
	} finally {
		// The screenshot browser of new covers, when one was started.
		await deps.covers?.close().catch(() => undefined);
	}
	stats.seconds = (Date.now() - started) / 1000;
	await job.progress(stats);
	await job.finish();
	return stats;
}
