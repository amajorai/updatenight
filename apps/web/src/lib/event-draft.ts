/**
 * What somebody filled in on the form that lists an event, kept in this tab
 * (sessionStorage) until the event is listed. Closing the form, a trip to
 * another page or a reload loses nothing. Like the drafts of the composer it
 * is only given back to the account that wrote it.
 */

import { isSendAttempt, type SendAttempt } from "../components/composer/drafts";

const STORE_KEY = "un:event-draft:v1";
const ATTEMPT_KEY = "un:event-attempt:v1";

/** The fields of the form, by the name each has there. */
const EVENT_FIELDS = [
	"title",
	"type",
	"startsAt",
	"endsAt",
	"mode",
	"location",
	"prize",
	"registrationUrl",
	"description",
	"tags",
] as const;

/** The text of each field, as it was typed. */
export type EventDraft = Partial<Record<(typeof EVENT_FIELDS)[number], string>>;

/** The part of sessionStorage the draft uses, so tests can pass their own. */
export interface TabStorage {
	getItem(key: string): string | null;
	removeItem(key: string): void;
	setItem(key: string, value: string): void;
}

// Reading the property already throws where the browser blocks storage, so it
// is asked for inside each try.
const tabStorage = (): TabStorage => window.sessionStorage;

/** What the form holds now. */
export function eventDraftOf(formData: FormData): EventDraft {
	const draft: EventDraft = {};
	for (const name of EVENT_FIELDS) {
		const value = formData.get(name);
		if (typeof value === "string") {
			draft[name] = value;
		}
	}
	return draft;
}

/** A stored value as the draft of `owner`, or null when it is not one. */
export function parseEventDraft(
	raw: string | null,
	owner: string
): EventDraft | null {
	if (!raw) {
		return null;
	}
	try {
		const stored = JSON.parse(raw) as {
			fields?: Record<string, unknown> | null;
			owner?: unknown;
		} | null;
		if (stored?.owner !== owner) {
			return null;
		}
		const draft: EventDraft = {};
		for (const name of EVENT_FIELDS) {
			const value = stored.fields?.[name];
			if (typeof value === "string") {
				draft[name] = value;
			}
		}
		return draft;
	} catch {
		return null;
	}
}

/** What `owner` filled in before; the draft of anybody else is deleted. */
export function readEventDraft(
	owner: string,
	storage = tabStorage
): EventDraft {
	try {
		const raw = storage().getItem(STORE_KEY);
		const draft = parseEventDraft(raw, owner);
		if (raw && !draft) {
			storage().removeItem(STORE_KEY);
		}
		return draft ?? {};
	} catch {
		// Storage is off: the form starts empty.
		return {};
	}
}

/** Keeps what is filled in, and says whether the browser took it. */
export function keepEventDraft(
	owner: string,
	fields: EventDraft,
	storage = tabStorage
): boolean {
	try {
		storage().setItem(STORE_KEY, JSON.stringify({ fields, owner }));
		return true;
	} catch {
		// Storage is off or full: the form works, only without a memory.
		return false;
	}
}

/**
 * The last try of `owner` to list an event that did not answer with success.
 * Listing the same again after a reload uses its key, so it is listed once.
 */
export function readEventAttempt(
	owner: string,
	storage = tabStorage
): SendAttempt | null {
	try {
		const stored = JSON.parse(storage().getItem(ATTEMPT_KEY) ?? "null") as {
			attempt?: unknown;
			owner?: unknown;
		} | null;
		return stored?.owner === owner && isSendAttempt(stored.attempt)
			? stored.attempt
			: null;
	} catch {
		// Storage is off, or holds something else: there was no try.
		return null;
	}
}

/** Keeps the try that is about to be sent. */
export function keepEventAttempt(
	owner: string,
	attempt: SendAttempt,
	storage = tabStorage
): void {
	try {
		storage().setItem(ATTEMPT_KEY, JSON.stringify({ attempt, owner }));
	} catch {
		// Storage is off or full: the open form still knows its last try.
	}
}

/** The event is listed, so its draft and the try to list it are done. */
export function dropEventDraft(storage = tabStorage): void {
	try {
		storage().removeItem(STORE_KEY);
		storage().removeItem(ATTEMPT_KEY);
	} catch {
		// Storage is off: there was none.
	}
}
