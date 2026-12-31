import { CATALOG_ENTRY_KINDS } from "@updatenight/types/entry";
import { z } from "zod";
import { canonicalizeUrl, repoLinkFromAnswer } from "./canonical-url.ts";
import type { SourceContent } from "./content.ts";
import { asWebsite } from "./covers-rules.ts";
import type { PipelineDeps } from "./deps.ts";
import {
	cleanModelUrl,
	decideEntryStatus,
	slugify,
	sortCategoriesAndTags,
	stripDashes,
} from "./extract-rules.ts";
import type { SharePayload } from "./shares.ts";
import type { TriageKind } from "./triage-rules.ts";

const text = (max: number) =>
	z
		.string()
		.transform((value) => value.trim().slice(0, max))
		.optional()
		.catch(undefined);

/** Kept as one phrase: failure-causes.ts sorts a failed row by it. */
export const NO_PRODUCT_NAME = "answer had no product name";

/**
 * A field the model got wrong falls back to nothing, but an entry without a
 * name is no answer at all: refused here, the model is asked again and told
 * why, instead of the item failing on one badly shaped answer.
 */
export const ExtractAnswerSchema = z
	.object({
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
	})
	.superRefine((answer, context) => {
		if (answer.verdict === "entry" && !answer.name) {
			context.addIssue({
				code: "custom",
				message: `${NO_PRODUCT_NAME}; put it in "name" at the top level of the JSON`,
				path: ["name"],
			});
		}
	});

export type ExtractAnswer = z.infer<typeof ExtractAnswerSchema>;

// biome-ignore lint/suspicious/noExplicitAny: lean mongoose rows
export type Row = any;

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
	const repoUrl =
		githubUrl ?? (await publicUrl(deps, repoLinkFromAnswer(answer.repoUrl)));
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
	const kind = answer.kind ?? triageKind;
	// The page of a component is under its library. A shared link names no
	// library, so a component waits as a draft until a person gives it one.
	const canPublish = content.state === "ok" && kind !== "component";
	const status = canPublish
		? decideEntryStatus({
				name,
				tagline,
				description,
				categories,
				confidence: answer.confidence,
			})
		: "draft";
	// The publisher the AI names; when it names none, or the lookup fails,
	// the maker the tool's own addresses name (a draft only joins a maker
	// that exists). A component has none of its own: it belongs to its
	// component library.
	const brandId =
		(await deps
			.resolveBrandId(
				{ brandName: answer.brandName, brandWebsite: answer.brandWebsite },
				repoUrl
			)
			.catch(() => undefined)) ??
		(kind === "component"
			? undefined
			: await deps.makers?.brandIdFor({ homepageUrl, name, repoUrl, status }));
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
