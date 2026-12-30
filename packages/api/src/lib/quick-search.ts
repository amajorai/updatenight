import type {
	QuickSearchPerson,
	QuickSearchPost,
	QuickSearchProject,
	QuickSearchReply,
} from "@updatenight/types";
import { entryPagePath } from "@updatenight/types/entry-path";

// The rows of the composer's quick search: short excerpts of posts and
// replies, people and projects. Pure helpers, so the route stays small and
// the shapes are tested without a database.

/** At most this many rows in each group of the answer. */
export const QUICK_SEARCH_LIMIT = 3;

/** How long the excerpt of a post or a reply is. */
export const QUICK_EXCERPT_LENGTH = 140;

/** How long the line naming the post a reply answers is. */
export const QUICK_TITLE_LENGTH = 60;

const MARKDOWN_MARKS = /[*~`>]+/g;
// "# Title" is a heading, "#agents" is a tag and "C#" is a name.
const HEADING_MARKS = /^ {0,3}#{1,6}(?=\s|$)/gm;
// "_word_" is slanted, "snake_case" is a name.
const UNDERLINE_MARKS = /(^|[^\p{L}\p{N}_])_+|_+(?=[^\p{L}\p{N}_]|$)/gu;
const LINK = /\[([^\]]*)\]\([^)]*\)/g;
const SPACE = /\s+/g;

/**
 * A post body as one plain line of at most `max` characters: links become
 * their text, markdown marks are dropped and white space is folded. The same
 * rule as postExcerpt of the web app.
 */
export function quickExcerpt(body: string, max = QUICK_EXCERPT_LENGTH): string {
	const line = body
		.replace(LINK, "$1")
		.replace(HEADING_MARKS, "")
		.replace(MARKDOWN_MARKS, "")
		.replace(UNDERLINE_MARKS, "$1")
		.replace(SPACE, " ")
		.trim();
	if (line.length <= max) {
		return line;
	}
	const cut = line.slice(0, max - 3);
	const space = cut.lastIndexOf(" ");
	return `${space > max / 2 ? cut.slice(0, space) : cut}...`;
}

/**
 * The regular expression source that finds the query anywhere in a text,
 * from the prefix pattern of a keyword plan (which starts with "^").
 */
export function containsPattern(prefixPattern: string): string {
	return prefixPattern.startsWith("^") ? prefixPattern.slice(1) : prefixPattern;
}

/** A post as the quick search reads it. */
export interface QuickPostRow {
	_id: unknown;
	authorHandle: string;
	authorName: string;
	body?: string | null;
	createdAt: Date | string;
	replyToId?: unknown;
	rootId?: unknown;
}

/** The fields the quick search reads of a post. */
export const QUICK_POST_FIELDS = {
	_id: 1,
	authorHandle: 1,
	authorName: 1,
	body: 1,
	createdAt: 1,
	replyToId: 1,
	rootId: 1,
} as const;

/** A post as a row of the answer: the author, the time and an excerpt. */
export function toQuickPost(row: QuickPostRow): QuickSearchPost {
	return {
		author: { handle: row.authorHandle, name: row.authorName },
		createdAt: new Date(row.createdAt).toISOString(),
		excerpt: quickExcerpt(row.body ?? ""),
		id: String(row._id),
	};
}

/** The ids of the posts the replies answer and of their threads, each once. */
export function replyParentIds(rows: readonly QuickPostRow[]): string[] {
	const ids = new Set<string>();
	for (const row of rows) {
		for (const id of [row.replyToId, row.rootId]) {
			if (id) {
				ids.add(String(id));
			}
		}
	}
	return [...ids];
}

/** The first line of each listed post, by id, to name what a reply answers. */
export function titlesOf(
	parents: readonly { _id: unknown; body?: string | null }[]
): Map<string, string> {
	return new Map(
		parents.map((parent) => [
			String(parent._id),
			quickExcerpt(parent.body ?? "", QUICK_TITLE_LENGTH),
		])
	);
}

/**
 * A reply as a row of the answer, with the first line of the post it
 * answers. When that post is gone or not listed, the thread's first post
 * names it. Null when neither is there: the row is left out.
 */
export function toQuickReply(
	row: QuickPostRow,
	titles: ReadonlyMap<string, string>
): QuickSearchReply | null {
	const onTitle =
		(row.replyToId ? titles.get(String(row.replyToId)) : undefined) ??
		(row.rootId ? titles.get(String(row.rootId)) : undefined);
	if (onTitle === undefined) {
		return null;
	}
	return { ...toQuickPost(row), onTitle };
}

/** A public profile as the quick search reads it. */
export interface QuickPersonRow {
	displayName?: string | null;
	handle: string;
}

/** A person as a row of the answer: the handle and the name, nothing more. */
export function toQuickPerson(row: QuickPersonRow): QuickSearchPerson {
	return { handle: row.handle, name: row.displayName || row.handle };
}

/** A catalog entry as the quick search reads it. */
export interface QuickProjectRow {
	_id: unknown;
	componentLibrarySlug?: string | null;
	componentSlug?: string | null;
	github?: { stars?: number | null } | null;
	kind: string;
	logo?: string | null;
	name: string;
	slug: string;
}

/** The fields the quick search reads of an entry. */
export const QUICK_PROJECT_FIELDS = {
	_id: 1,
	componentLibrarySlug: 1,
	componentSlug: 1,
	"github.stars": 1,
	kind: 1,
	logo: 1,
	name: 1,
	slug: 1,
} as const;

/**
 * An entry as a row of the answer, with the path of its page. Null when the
 * entry has no page: the row is left out.
 */
export function toQuickProject(
	row: QuickProjectRow
): QuickSearchProject | null {
	const href = entryPagePath({
		componentLibrarySlug: row.componentLibrarySlug ?? undefined,
		componentSlug: row.componentSlug ?? undefined,
		kind: row.kind,
		slug: row.slug,
	});
	if (!href) {
		return null;
	}
	const stars = row.github?.stars;
	return {
		href,
		id: String(row._id),
		logo: row.logo ?? null,
		name: row.name,
		...(typeof stars === "number" ? { stars } : {}),
	};
}

/** The rows that are not null, at most the limit of a group. */
export function firstRows<T>(rows: readonly (T | null)[]): T[] {
	return rows
		.filter((row): row is T => row !== null)
		.slice(0, QUICK_SEARCH_LIMIT);
}
