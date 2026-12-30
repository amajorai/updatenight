// What the person typed in the popup, kept until the browser closes. A click
// beside the popup closes it, and the words must still be there when it opens
// again on the same page. Each page has one draft for the save form and one
// for a suggestion, so work in one tab leaves the words of another alone.

import { readSession, writeSession } from "./session-store";

export type DraftKind = "save" | "suggest";

const MAX_DRAFTS = 20;

interface Draft {
	url: string;
	fields: object;
}

const keyOf = (kind: DraftKind) => `un_draft_${kind}`;

function isDraft(value: unknown): value is Draft {
	if (typeof value !== "object" || value === null) return false;
	const { url, fields } = value as Partial<Draft>;
	return typeof url === "string" && typeof fields === "object" && fields !== null;
}

async function readAll(kind: DraftKind): Promise<Draft[]> {
	const kept = await readSession(keyOf(kind));
	return Array.isArray(kept) ? kept.filter(isDraft) : [];
}

// One change after the other, so a late keep cannot undo a drop.
let last: Promise<void> = Promise.resolve();
function change(kind: DraftKind, next: (kept: Draft[]) => Draft[]): Promise<void> {
	last = last
		.then(async () => writeSession(keyOf(kind), next(await readAll(kind))))
		.catch(() => undefined);
	return last;
}

/** Keeps the words typed for this address, and lets go of the oldest when there are too many. Never throws. */
export function keepDraft(kind: DraftKind, url: string, fields: object): Promise<void> {
	return change(kind, (kept) => [...kept.filter((draft) => draft.url !== url), { url, fields }].slice(-MAX_DRAFTS));
}

/** The fields kept for this address, laid over `start`. Null when there are none. */
export async function getDraft<T extends object>(kind: DraftKind, url: string, start: T): Promise<T | null> {
	await last;
	const kept = await readAll(kind).catch((): Draft[] => []);
	const draft = kept.find((one) => one.url === url);
	return draft ? { ...start, ...draft.fields } : null;
}

export function dropDraft(kind: DraftKind, url: string): Promise<void> {
	return change(kind, (kept) => kept.filter((draft) => draft.url !== url));
}
