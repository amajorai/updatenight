// Saves from the right-click menu, the shortcut and the card that did not go
// through, by request id, so Retry still works after the browser stopped the
// background. A save that went through is forgotten at once.

import type { SaveKind, SaveToastMessage } from "./save-messages";
import type { SaveItemInput } from "./self-library";
import { readSession, writeSession } from "./session-store";

const KEY = "un_pending_saves";
const MAX_PENDING = 20;

export interface PendingSave {
	input: SaveItemInput;
	kind: SaveKind;
	tabId: number | null;
	toast: Omit<SaveToastMessage, "phase">;
}

type Kept = [requestId: string, pending: PendingSave][];

async function readAll(): Promise<Kept> {
	const kept = await readSession(KEY);
	return Array.isArray(kept) ? (kept as Kept) : [];
}

// One change after the other, so two saves at once do not lose each other.
let last: Promise<void> = Promise.resolve();
function change(next: (kept: Kept) => Kept): Promise<void> {
	last = last
		.then(async () => writeSession(KEY, next(await readAll())))
		.catch(() => undefined);
	return last;
}

/** Keeps a save, and lets go of the oldest when there are too many. Never throws. */
export function keepPendingSave(requestId: string, pending: PendingSave): Promise<void> {
	return change((kept) => [...kept.filter(([id]) => id !== requestId), [requestId, pending] as Kept[number]].slice(-MAX_PENDING));
}

export function dropPendingSave(requestId: string): Promise<void> {
	return change((kept) => kept.filter(([id]) => id !== requestId));
}

export async function getPendingSave(requestId: string): Promise<PendingSave | null> {
	await last;
	const kept = await readAll().catch((): Kept => []);
	return kept.find(([id]) => id === requestId)?.[1] ?? null;
}
