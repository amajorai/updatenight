import type { QuickSearchResult, ReplyTargetType } from "@updatenight/types";
import type { ReplyTo } from "../community/thread/thread-model";
import type { DraftReplyTo } from "./drafts";

/**
 * The rules of the composer dock, kept apart from React so they can be
 * tested: which tabs it has, what its prompt says, where a reply goes, which
 * draft it keeps, and what Escape and Tab do.
 */

/** The post at the top of a thread page, which a reply answers by default. */
export interface DockFocusedPost {
	handle: string;
	id: string;
	/** The post is itself a reply, seen on its own page. */
	isReply: boolean;
}

/** The signed-in person the dock is shown to. */
export interface ComposerViewer {
	/** Their account, so a draft on this device is only given back to them. */
	id: string;
	image?: string | null;
	name: string;
}

/** Where the dock is, as the page that mounts it says. */
export type DockPlace =
	| { kind: "feed" }
	| {
			/** The post a reply answers when no reply is picked. */
			focused: DockFocusedPost;
			kind: "post";
	  }
	| {
			id: string;
			itemType: ReplyTargetType;
			kind: "item";
			/** The item's name, as the prompt says it. */
			label: string;
	  };

/** The dock's tabs that ship today. */
export type DockMode = "post" | "search" | "ai";

export interface DockTab {
	label: string;
	mode: DockMode;
}

/** A place where the dock writes replies, not new posts. */
export function isReplyPlace(place: DockPlace): boolean {
	return place.kind === "post" || place.kind === "item";
}

/**
 * Post on the feed, Reply on a thread, then Search, then AI for a signed-in
 * person, as the chat needs an account.
 */
export function dockTabs(place: DockPlace, signedIn: boolean): DockTab[] {
	const tabs: DockTab[] = [
		{ label: isReplyPlace(place) ? "Reply" : "Post", mode: "post" },
		{ label: "Search", mode: "search" },
	];
	return signedIn ? [...tabs, { label: "AI", mode: "ai" }] : tabs;
}

/**
 * The next tab with Tab (step 1) or Shift+Tab (step -1). Null past either
 * end: there the key leaves the box, as it does everywhere else.
 */
export function nextMode(
	tabs: DockTab[],
	current: DockMode,
	step: 1 | -1
): DockMode | null {
	const index = tabs.findIndex((tab) => tab.mode === current);
	return tabs[index + step]?.mode ?? null;
}

/**
 * What stays in the box once `sent` went out and `now` is written there:
 * nothing when no word was added, only the new words when they follow the
 * sent ones, and all of it when the sent words were changed.
 */
export function restAfterSend(sent: string, now: string): string {
	const before = sent.trim();
	const after = now.trim();
	return after.startsWith(before) ? after.slice(before.length).trim() : now;
}

/** Whom a reply on this page answers when no reply is picked, as words. */
function replyLabel(place: DockPlace): string | null {
	if (place.kind === "post") {
		return `@${place.focused.handle}`;
	}
	if (place.kind === "item") {
		return place.label;
	}
	return null;
}

export const SEARCH_PROMPT = "Search posts, people and projects";
export const ASK_PROMPT = "Ask Update Night";

/** The words in the resting pill and the empty editor. */
export function promptText(
	place: DockPlace,
	mode: DockMode,
	signedIn: boolean
): string {
	if (mode === "search") {
		return SEARCH_PROMPT;
	}
	if (mode === "ai") {
		return ASK_PROMPT;
	}
	const label = replyLabel(place);
	if (!signedIn) {
		return label ? `Sign in to reply to ${label}` : "Sign in to post";
	}
	if (label) {
		return `Reply to ${label}`;
	}
	return "What are you working on?";
}

/**
 * The "Replying to @name" chip. A picked reply can be cleared; the post of a
 * post page is always answered, so its chip has no ×. Elsewhere no chip
 * shows until a reply is picked.
 */
export function replyChip(
	place: DockPlace,
	replyTo: DraftReplyTo | null
): { handle: string; removable: boolean } | null {
	if (replyTo) {
		const isDefault = place.kind === "post" && replyTo.id === place.focused.id;
		return { handle: replyTo.handle, removable: !isDefault };
	}
	if (place.kind === "post") {
		return { handle: place.focused.handle, removable: false };
	}
	return null;
}

/** What the API takes to send the reply, or null for a new post. */
export function replyPayload(
	place: DockPlace,
	replyTo: DraftReplyTo | null
): ReplyTo | null {
	if (replyTo) {
		return { replyToId: replyTo.id };
	}
	if (place.kind === "post") {
		return { replyToId: place.focused.id };
	}
	if (place.kind === "item") {
		return { target: { itemId: place.id, itemType: place.itemType } };
	}
	return null;
}

/** The localStorage scope of the place's draft. */
export function draftScope(place: DockPlace): string {
	switch (place.kind) {
		case "feed":
			return "feed";
		case "post":
			return `${place.focused.isReply ? "reply" : "post"}:${place.focused.id}`;
		default:
			return `item:${place.itemType}:${place.id}`;
	}
}

/** What Escape does next, from the innermost thing open. */
export type EscapeStep = "panel" | "chip" | "collapse" | "blur";

export function escapeStep({
	chipRemovable,
	expanded,
	panelOpen,
}: {
	chipRemovable: boolean;
	expanded: boolean;
	panelOpen: boolean;
}): EscapeStep {
	if (panelOpen) {
		return "panel";
	}
	if (chipRemovable) {
		return "chip";
	}
	if (expanded) {
		return "collapse";
	}
	return "blur";
}

/** The parts of an element the "/" shortcut needs to know. */
export interface KeyTarget {
	isContentEditable?: boolean;
	tagName?: string;
}

const FIELDS = new Set(["INPUT", "SELECT", "TEXTAREA"]);

/** "/" is typed into a field, not taken as the shortcut, inside one. */
export function isTypingTarget(target: KeyTarget | null): boolean {
	if (!target) {
		return false;
	}
	return (
		target.isContentEditable === true ||
		FIELDS.has((target.tagName ?? "").toUpperCase())
	);
}

/** The shortest query that searches. */
export const SEARCH_MIN_LENGTH = 2;
export const SEARCH_MAX_LENGTH = 200;

/** The first half of an emoji whose second half was cut off. */
const HALF_CHARACTER = /[\uD800-\uDBFF]$/;

/** Where the visible character at this place starts. An emoji can be long. */
function characterStart(text: string, at: number): number | undefined {
	// Older browsers have no Segmenter.
	if (typeof Intl.Segmenter !== "function") {
		return;
	}
	const letters = new Intl.Segmenter(undefined, { granularity: "grapheme" });
	return letters.segment(text).containing(at)?.index;
}

/**
 * The text on one line, no longer than a search takes. An emoji at the cut
 * goes as a whole: half of one cannot be put in an address.
 */
function searchLine(text: string): string {
	const line = text.trim().replace(/\s+/g, " ");
	if (line.length <= SEARCH_MAX_LENGTH) {
		return line;
	}
	const end = characterStart(line, SEARCH_MAX_LENGTH) || SEARCH_MAX_LENGTH;
	return line.slice(0, end).replace(HALF_CHARACTER, "");
}

/** The query as it is sent, or null while it is too short to search. */
export function searchQuery(text: string): string | null {
	const q = searchLine(text);
	return q.length >= SEARCH_MIN_LENGTH ? q : null;
}

/** The full search page for a query. */
export function searchPageHref(q: string): string {
	return `/search?q=${encodeURIComponent(q.trim())}`;
}

export interface TextPart {
	match: boolean;
	text: string;
}

const SPACES = /\s+/;

function escapeRegex(text: string): string {
	return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/** A line split where it matches the words of the query, to bold them. */
export function highlightParts(text: string, q: string): TextPart[] {
	const words = q
		.trim()
		.split(SPACES)
		.filter((word) => word.length >= SEARCH_MIN_LENGTH)
		.map(escapeRegex);
	if (words.length === 0) {
		return text ? [{ match: false, text }] : [];
	}
	const pattern = new RegExp(`(${words.join("|")})`, "gi");
	const parts: TextPart[] = [];
	for (const [index, piece] of text.split(pattern).entries()) {
		if (piece) {
			parts.push({ match: index % 2 === 1, text: piece });
		}
	}
	return parts;
}

/** What is written in each tab. */
export interface DockWords {
	postText: string;
	query: string;
	question: string;
}

/**
 * The words carried to the other tab when the mode changes. They go to Search
 * as a one-line query, and into a post or a question only while that is
 * empty, so they never overwrite a draft. `postText` is null when the post
 * stays as it is.
 */
export function carryText({
	from,
	postText,
	query,
	question,
	to,
}: DockWords & { from: DockMode; to: DockMode }): {
	postText: string | null;
	query: string;
	question: string;
} {
	const words = { ai: question, post: postText, search: query }[from].trim();
	const kept = { postText: null, query, question };
	if (!words || from === to) {
		return kept;
	}
	if (to === "search") {
		return { ...kept, query: searchLine(words) };
	}
	if (to === "ai") {
		return question.trim() ? kept : { ...kept, question: words };
	}
	return postText.trim() ? kept : { ...kept, postText: words };
}

/** One row of the search panel, in the order the arrow keys walk them. */
export type SearchRow =
	| { group: "posts" | "replies"; href: string; id: string; kind: "post" }
	| { group: "people"; href: string; id: string; kind: "person" }
	| { group: "projects"; href: string; id: string; kind: "project" }
	| { group: "all"; href: string; id: string; kind: "all" };

export const SEARCH_GROUPS = [
	{ key: "posts", label: "Posts" },
	{ key: "replies", label: "Replies" },
	{ key: "people", label: "People" },
	{ key: "projects", label: "Projects" },
] as const;

/** The most rows a group shows. */
export const SEARCH_GROUP_ROWS = 3;

/**
 * The rows of the panel: Posts, Replies, People, Projects, three each, then
 * "See all results". Empty groups have no rows.
 */
export function searchRows(result: QuickSearchResult): SearchRow[] {
	const rows: SearchRow[] = [];
	for (const post of result.posts.slice(0, SEARCH_GROUP_ROWS)) {
		rows.push({
			group: "posts",
			href: `/posts/${post.id}`,
			id: `post-${post.id}`,
			kind: "post",
		});
	}
	for (const reply of result.replies.slice(0, SEARCH_GROUP_ROWS)) {
		rows.push({
			group: "replies",
			href: `/posts/${reply.id}`,
			id: `reply-${reply.id}`,
			kind: "post",
		});
	}
	for (const person of result.people.slice(0, SEARCH_GROUP_ROWS)) {
		rows.push({
			group: "people",
			href: `/people/${person.handle}`,
			id: `person-${person.handle}`,
			kind: "person",
		});
	}
	for (const project of result.projects.slice(0, SEARCH_GROUP_ROWS)) {
		rows.push({
			group: "projects",
			href: project.href,
			id: `project-${project.id}`,
			kind: "project",
		});
	}
	rows.push({
		group: "all",
		href: searchPageHref(result.q),
		id: "all",
		kind: "all",
	});
	return rows;
}

/** The row Up or Down lands on, wrapping round; -1 is the box itself. */
export function stepRow(current: number, count: number, step: 1 | -1): number {
	if (count === 0) {
		return -1;
	}
	if (current === -1) {
		return step === 1 ? 0 : count - 1;
	}
	return (current + step + count) % count;
}
