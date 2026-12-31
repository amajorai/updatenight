/**
 * What a run of the reference import would take: the public links that are
 * not in the directory and that no import has looked at before. Reads only,
 * so a dry run is this and nothing else.
 */
import type { PipelineDeps } from "../bulk/deps.ts";
import { loadEntryIndex } from "../bulk/extract.ts";
import { chunk } from "../bulk/run-pool.ts";
import {
	type PublicReference,
	type ReferenceModels,
	readPublicReferences,
} from "./sources.ts";

/** How far back a scheduled run looks; older links are the backfill's. */
export const LOOKBACK_MS = 7 * 24 * 60 * 60 * 1000;
/** Most new links of one person in a scheduled run, so nobody fills it. */
export const MAX_LINKS_PER_PERSON = 3;
/** Posts and projects remembered per link. */
const MAX_REFS = 20;
const URLS_PER_QUERY = 500;

/** Every kind a stored link can have, for the unique index on kind and url. */
export const STORED_KINDS = [
	"component-library",
	"discord",
	"feed",
	"github",
	"manual",
	"reference",
	"telegram",
	"text-paste",
	"trending",
	"url",
];

/** The rows of this import that a run has not finished. */
export const WAITING_REFERENCES = {
	kind: "reference",
	processed: false,
	failed: { $ne: true },
} as const;

export interface ReferenceDeps {
	pipeline: PipelineDeps;
	sources: ReferenceModels;
}

export interface PlanOptions {
	/** Every public link there is, instead of the last days only. */
	backfill?: boolean;
	limit: number;
}

/** One link and the public places it is in, the first one first. */
export interface LinkToImport {
	at: Date;
	personId: string;
	refs: string[];
	url: string;
}

export interface ReferenceCounts {
	/** Links that an earlier import already looked at. */
	alreadyChecked: number;
	inDirectory: number;
	/** Different links found that may be tools. */
	links: number;
	/** Links that are neither in the directory nor looked at. */
	newLinks: number;
	posts: number;
	projects: number;
	/** New links this run takes. */
	taking: number;
	/** Links of earlier runs that still wait; they count in the limit. */
	waiting: number;
}

export interface ImportPlan {
	counts: ReferenceCounts;
	take: LinkToImport[];
}

function groupByUrl(references: readonly PublicReference[]): LinkToImport[] {
	const links = new Map<string, LinkToImport>();
	for (const { at, personId, ref, url } of references) {
		const link = links.get(url);
		if (!link) {
			links.set(url, { at, personId, refs: [ref], url });
		} else if (link.refs.length < MAX_REFS && !link.refs.includes(ref)) {
			link.refs.push(ref);
		}
	}
	return [...links.values()];
}

async function checkedUrls(
	pipeline: PipelineDeps,
	links: readonly LinkToImport[]
): Promise<Set<string>> {
	const checked = new Set<string>();
	for (const part of chunk(links, URLS_PER_QUERY)) {
		const urls: string[] = await pipeline.models.RawSource.distinct("url", {
			kind: { $in: STORED_KINDS },
			url: { $in: part.map((link) => link.url) },
		});
		for (const url of urls) {
			checked.add(url);
		}
	}
	return checked;
}

/** At most `room` links, and at most `perPerson` of the same person. */
function fairShare(
	links: readonly LinkToImport[],
	room: number,
	perPerson: number
): LinkToImport[] {
	const taken: LinkToImport[] = [];
	const byPerson = new Map<string, number>();
	for (const link of links) {
		if (taken.length >= room) {
			break;
		}
		const count = byPerson.get(link.personId) ?? 0;
		if (count < perPerson) {
			byPerson.set(link.personId, count + 1);
			taken.push(link);
		}
	}
	return taken;
}

export async function planImport(
	{ pipeline, sources }: ReferenceDeps,
	options: PlanOptions
): Promise<ImportPlan> {
	const since = new Date(pipeline.now().getTime() - LOOKBACK_MS);
	const { posts, projects, references } = await readPublicReferences(
		sources,
		options.backfill ? {} : { since }
	);
	const links = groupByUrl(references);
	const directory = await loadEntryIndex(pipeline);
	const unknown = links.filter((link) => !directory.find([link.url]));
	const checked = await checkedUrls(pipeline, unknown);
	const fresh = unknown.filter((link) => !checked.has(link.url));
	const waiting =
		await pipeline.models.RawSource.countDocuments(WAITING_REFERENCES);
	const take = fairShare(
		fresh,
		Math.max(0, options.limit - waiting),
		// Somebody watches a backfill, and one person may have most old links.
		options.backfill ? Number.POSITIVE_INFINITY : MAX_LINKS_PER_PERSON
	);
	return {
		counts: {
			alreadyChecked: unknown.length - fresh.length,
			inDirectory: links.length - unknown.length,
			links: links.length,
			newLinks: fresh.length,
			posts,
			projects,
			taking: take.length,
			waiting,
		},
		take,
	};
}
