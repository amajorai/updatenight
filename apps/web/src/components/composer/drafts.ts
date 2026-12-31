import { isWebUrl, type KeptPhoto } from "../community/post-photos/photo-rules";

/**
 * Drafts of the docked composer, kept in localStorage so a reload, a closed
 * tab or a trip to another page loses nothing. One draft per place:
 * `feed`, `post:<id>` (a reply to the post), `reply:<id>` (a reply
 * to one reply in a thread) and `item:<type>:<id>` (a reply under a news
 * story or a catalog entry). A draft keeps the uploaded photos and is only
 * given back to the account that wrote it. The posts saved with "Save draft"
 * live in the account instead (saved-drafts.ts); `savedKey` links the two.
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

/** A try to post the draft: what was sent, and the key it was sent with. */
export interface SendAttempt {
	content: string;
	key: string;
}

export interface StoredDraft {
	/** The post takes reactions (feed only). */
	allowReactions?: boolean;
	/** The last try to post it that did not answer with success. */
	attempt?: SendAttempt | null;
	/** The draft had photos that were not uploaded yet, which were not kept. */
	hadPhotos?: boolean;
	/** The kind of post (feed only). */
	kind: string | null;
	markdown: string;
	/** The account that wrote it; null on a draft from before this was kept. */
	owner?: string | null;
	photos?: KeptPhoto[];
	/** The project attached to a post (feed only). */
	projectId: string | null;
	/** The reply the draft answers, when it answers one reply in a thread. */
	replyTo: DraftReplyTo | null;
	/** When it was saved, in ms since 1970. */
	savedAt: number;
	/** The saved draft of the account that is open here, if any. */
	savedKey?: string | null;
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

/**
 * The try to post `content`: the last one again when it sent the same, since
 * that post may have arrived without an answer, else a new one.
 */
export function attemptFor(
	last: SendAttempt | null,
	content: string,
	makeKey: () => string
): SendAttempt {
	return last?.content === content ? last : { content, key: makeKey() };
}

/** Whether a stored value is a try to post something. */
export function isSendAttempt(value: unknown): value is SendAttempt {
	const attempt = value as SendAttempt | null;
	return (
		typeof attempt === "object" &&
		attempt !== null &&
		typeof attempt.content === "string" &&
		typeof attempt.key === "string"
	);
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

function isKeptPhoto(value: unknown): value is KeptPhoto {
	const photo = value as KeptPhoto | null;
	return (
		typeof photo === "object" &&
		photo !== null &&
		typeof photo.alt === "string" &&
		typeof photo.id === "string" &&
		typeof photo.name === "string" &&
		isWebUrl(photo.url)
	);
}

/** Whether another account on this browser wrote the draft. */
function isOfAnother(draft: StoredDraft, owner: string | null): boolean {
	return Boolean(owner && draft.owner && draft.owner !== owner);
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
		...(draft.allowReactions === true && { allowReactions: true }),
		...(isSendAttempt(draft.attempt) && { attempt: draft.attempt }),
		hadPhotos: draft.hadPhotos === true,
		kind: typeof draft.kind === "string" ? draft.kind : null,
		markdown: draft.markdown,
		owner: typeof draft.owner === "string" ? draft.owner : null,
		photos: Array.isArray(draft.photos) ? draft.photos.filter(isKeptPhoto) : [],
		projectId: typeof draft.projectId === "string" ? draft.projectId : null,
		replyTo: isDraftReplyTo(draft.replyTo) ? draft.replyTo : null,
		savedAt: draft.savedAt,
		savedKey: typeof draft.savedKey === "string" ? draft.savedKey : null,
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
 * Drops drafts older than 14 days, ones that cannot be read, ones another
 * account than `owner` wrote on this browser, and the oldest past the 30 kept.
 */
export function pruneDrafts(
	storage: DraftStorage,
	now: number,
	owner: string | null = null
): void {
	const kept: { key: string; savedAt: number }[] = [];
	for (const key of draftKeys(storage)) {
		const draft = parseDraft(storage.getItem(key));
		if (
			!draft ||
			now - draft.savedAt > DRAFT_MAX_AGE_MS ||
			isOfAnother(draft, owner)
		) {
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

/**
 * The draft of a place, or null when there is none, it is too old, or another
 * account than `owner` wrote it.
 */
export function readDraft(
	storage: DraftStorage,
	scope: string,
	now: number,
	owner: string | null = null
): StoredDraft | null {
	const draft = parseDraft(storage.getItem(draftKey(scope)));
	if (
		!draft ||
		now - draft.savedAt > DRAFT_MAX_AGE_MS ||
		isOfAnother(draft, owner)
	) {
		return null;
	}
	return draft;
}

/** Nothing worth keeping: no words, no photo and none that was lost. */
function isEmptyDraft(draft: StoredDraft): boolean {
	return (
		draft.markdown.trim().length === 0 &&
		!draft.photos?.length &&
		!draft.hadPhotos
	);
}

/** Saves a draft; an empty one clears the place instead. */
export function writeDraft(
	storage: DraftStorage,
	scope: string,
	draft: StoredDraft
): void {
	if (isEmptyDraft(draft)) {
		storage.removeItem(draftKey(scope));
		return;
	}
	try {
		storage.setItem(draftKey(scope), JSON.stringify(draft));
	} catch {
		// Storage full or blocked: the draft lives on in the page only.
		return;
	}
	pruneDrafts(storage, draft.savedAt, draft.owner);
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
