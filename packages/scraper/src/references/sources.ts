/**
 * Where the reference import reads links from: posts and showcase projects
 * that anyone can open. This list is the privacy rule. Library items, stacks,
 * onboarding picks and everything of a person whose profile is not public are
 * not in it, and the import is not given their models, so a private item can
 * never become a public entry.
 */
import { extractUrlsFromText } from "../bulk/canonical-url.ts";
import type { Model } from "../bulk/deps.ts";
import { toolLinks } from "./link-rules.ts";

/** The two models the import may read from. */
export interface ReferenceModels {
	posts: Model;
	projects: Model;
}

/**
 * The records anyone may see, as LISTED of the community routes
 * (packages/api/src/routes/community-visibility.ts). A reply counts only
 * when the person who wrote it has a public profile too.
 */
const LISTED = { status: "published", ownerPublic: true } as const;
export const PUBLIC_POSTS = {
	...LISTED,
	deletedAt: null,
	body: { $regex: "https?://", $options: "i" },
} as const;
export const PUBLIC_PROJECTS = LISTED;

/** One link in one public post or project. */
export interface PublicReference {
	at: Date;
	/** Who shared it, for the fair share of a run. Never stored. */
	personId: string;
	/** `post:<id>` or `project:<id>`. */
	ref: string;
	url: string;
}

export interface ReferenceQuery {
	/** Only these posts and projects, named as `ref`. */
	refs?: readonly string[];
	/** Only what was shared since then. */
	since?: Date;
}

export interface PublicReferences {
	/** Public posts read that hold a link. */
	posts: number;
	/** Public projects read. */
	projects: number;
	references: PublicReference[];
}

type Row = Record<string, unknown>;

const BATCH = 500;

/** The rows of a filter, oldest first, a batch at a time. */
async function* inBatches(
	model: Model,
	filter: Row,
	fields: Record<string, 1>
): AsyncGenerator<Row> {
	let after: Row = {};
	for (;;) {
		const rows: Row[] = await model
			.find({ $and: [filter, after] })
			.select(fields)
			.sort({ _id: 1 })
			.limit(BATCH)
			.lean();
		yield* rows;
		if (rows.length < BATCH) {
			return;
		}
		after = { _id: { $gt: rows.at(-1)?._id } };
	}
}

function idsOf(prefix: string, refs: readonly string[]): string[] {
	return refs
		.filter((ref) => ref.startsWith(prefix))
		.map((ref) => ref.slice(prefix.length));
}

function narrowed(filter: Row, prefix: string, query: ReferenceQuery): Row {
	return {
		...filter,
		...(query.since ? { createdAt: { $gte: query.since } } : {}),
		...(query.refs ? { _id: { $in: idsOf(prefix, query.refs) } } : {}),
	};
}

function referencesOf(
	row: Row,
	ref: string,
	personId: unknown,
	urls: readonly string[]
): PublicReference[] {
	const at = new Date(row.createdAt as Date);
	return toolLinks(urls).map((url) => ({
		at,
		personId: String(personId),
		ref,
		url,
	}));
}

/** The links of the public posts and projects, oldest first. */
export async function readPublicReferences(
	models: ReferenceModels,
	query: ReferenceQuery = {}
): Promise<PublicReferences> {
	const found: PublicReferences = { posts: 0, projects: 0, references: [] };
	const posts = inBatches(
		models.posts,
		narrowed(PUBLIC_POSTS, "post:", query),
		{ authorId: 1, body: 1, createdAt: 1 }
	);
	for await (const post of posts) {
		found.posts++;
		found.references.push(
			...referencesOf(
				post,
				`post:${post._id}`,
				post.authorId,
				extractUrlsFromText(String(post.body ?? ""))
			)
		);
	}
	const projects = inBatches(
		models.projects,
		narrowed(PUBLIC_PROJECTS, "project:", query),
		{ createdAt: 1, demoUrl: 1, ownerId: 1, sourceUrl: 1 }
	);
	for await (const project of projects) {
		found.projects++;
		found.references.push(
			...referencesOf(
				project,
				`project:${project._id}`,
				project.ownerId,
				[project.demoUrl, project.sourceUrl].filter(
					(url): url is string => typeof url === "string" && url !== ""
				)
			)
		);
	}
	found.references.sort((a, b) => a.at.getTime() - b.at.getTime());
	return found;
}
