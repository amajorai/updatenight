// What the person typed in the popup, kept until the browser closes. A click
// beside the popup closes it, and the words must still be there when it opens
// again on the same page. One draft for the save form, one for a suggestion.

import { dropSession, readSession, writeSession } from "./session-store";

export type DraftKind = "save" | "suggest";

const keyOf = (kind: DraftKind) => `un_draft_${kind}`;

export async function keepDraft(kind: DraftKind, url: string, fields: object): Promise<void> {
	await writeSession(keyOf(kind), { url, fields }).catch(() => undefined);
}

/** The fields kept for this address, laid over `start`. Null when there are none. */
export async function getDraft<T extends object>(kind: DraftKind, url: string, start: T): Promise<T | null> {
	const kept = (await readSession(keyOf(kind)).catch(() => null)) as { url?: unknown; fields?: unknown } | null | undefined;
	if (!kept || kept.url !== url || typeof kept.fields !== "object" || kept.fields === null) return null;
	return { ...start, ...kept.fields };
}

export async function dropDraft(kind: DraftKind): Promise<void> {
	await dropSession(keyOf(kind)).catch(() => undefined);
}
