/**
 * Drafts of the docked composer, kept in localStorage so a reload, a closed
 * tab or a trip to another page loses nothing. One draft per place:
 * `feed`, `post:<id>` (a reply to the post), `reply:<id>` (a reply
 * to one reply in a thread) and `item:<type>:<id>` (a reply under a news
 * story or a catalog entry). Photos are never kept: their uploads expire.
 */

export const DRAFT_PREFIX = "un:draft:v1:";
/** Drafts older than this are dropped when the composer loads. */
export const DRAFT_MAX_AGE_MS = 14 * 24 * 60 * 60 * 1000;
/** At most this many drafts are kept; the oldest go first. */
export const DRAFT_MAX_COUNT = 30;
/** A draft is saved this long after the last keystroke. */
export const DRAFT_SAVE_DELAY_MS = 400;

export interface DraftReplyTo {
	handle: string;
	id: string;
}

export interface StoredDraft {
	/** The draft had photos, which were not kept. */
	hadPhotos?: boolean;
	/** The kind of post (feed only). */
	kind: string | null;
	markdown: string;
	/** The project attached to a post (feed only). */
	projectId: string | null;
	/** The reply the draft answers, when it answers one reply in a thread. */
	replyTo: DraftReplyTo | null;
	/** When it was saved, in ms since 1970. */
	savedAt: number;
}

/** The part of localStorage the drafts use, so tests can pass a map. */
export interface DraftStorage {
	getItem(key: string): string | null;
	key(index: number): string | null;
	readonly length: number;
	removeItem(key: string): void;
	setItem(key: string, value: string): void;
}

export function draftKey(scope: string): string {
	return `${DRAFT_PREFIX}${scope}`;
}

function isDraftReplyTo(value: unknown): value is DraftReplyTo {
	const reply = value as DraftReplyTo | null;
	return (
		typeof reply === "object" &&
		reply !== null &&
		typeof reply.id === "string" &&
		typeof reply.handle === "string"
	);
}

/** A stored value as a draft, or null when it is not one. */
export function parseDraft(raw: string | null): StoredDraft | null {
	if (!raw) {
		return null;
	}
	let value: unknown;
	try {
		value = JSON.parse(raw);
	} catch {
		return null;
	}
	const draft = value as Partial<StoredDraft> | null;
	if (
		typeof draft !== "object" ||
		draft === null ||
		typeof draft.markdown !== "string" ||
		typeof draft.savedAt !== "number"
	) {
		return null;
	}
	return {
		hadPhotos: draft.hadPhotos === true,
		kind: typeof draft.kind === "string" ? draft.kind : null,
		markdown: draft.markdown,
		projectId: typeof draft.projectId === "string" ? draft.projectId : null,
		replyTo: isDraftReplyTo(draft.replyTo) ? draft.replyTo : null,
		savedAt: draft.savedAt,
	};
}

function draftKeys(storage: DraftStorage): string[] {
	const keys: string[] = [];
	for (let index = 0; index < storage.length; index += 1) {
		const key = storage.key(index);
		if (key?.startsWith(DRAFT_PREFIX)) {
			keys.push(key);
		}
	}
	return keys;
}

/**
 * Drops drafts older than 14 days, ones that cannot be read, and the oldest
 * past the 30 kept.
 */
export function pruneDrafts(storage: DraftStorage, now: number): void {
	const kept: { key: string; savedAt: number }[] = [];
	for (const key of draftKeys(storage)) {
		const draft = parseDraft(storage.getItem(key));
		if (!draft || now - draft.savedAt > DRAFT_MAX_AGE_MS) {
			storage.removeItem(key);
		} else {
			kept.push({ key, savedAt: draft.savedAt });
		}
	}
	const newestFirst = kept.toSorted((a, b) => b.savedAt - a.savedAt);
	for (const { key } of newestFirst.slice(DRAFT_MAX_COUNT)) {
		storage.removeItem(key);
	}
}

/** The draft of a place, or null when there is none or it is too old. */
export function readDraft(
	storage: DraftStorage,
	scope: string,
	now: number
): StoredDraft | null {
	const draft = parseDraft(storage.getItem(draftKey(scope)));
	if (!draft || now - draft.savedAt > DRAFT_MAX_AGE_MS) {
		return null;
	}
	return draft;
}

/** Saves a draft; an empty one clears the place instead. */
export function writeDraft(
	storage: DraftStorage,
	scope: string,
	draft: StoredDraft
): void {
	if (draft.markdown.trim().length === 0) {
		storage.removeItem(draftKey(scope));
		return;
	}
	try {
		storage.setItem(draftKey(scope), JSON.stringify(draft));
	} catch {
		// Storage full or blocked: the draft lives on in the page only.
		return;
	}
	pruneDrafts(storage, draft.savedAt);
}

export function clearDraft(storage: DraftStorage, scope: string): void {
	storage.removeItem(draftKey(scope));
}

/** The browser's localStorage, or null where it is blocked. */
export function browserDraftStorage(): DraftStorage | null {
	try {
		return typeof window === "undefined" ? null : window.localStorage;
	} catch {
		return null;
	}
}
