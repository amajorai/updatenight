import { apiDelete, apiGet, apiPut } from "@/src/lib/api";
import { itemSaves } from "@/src/lib/live-state";

// The saves of posts and news stories. The rows on screen ask in one request
// which of them the signed-in person saved, since a list may come from a
// shared cache and does not know. Saves of tools are in saved-lookup.ts.

export type SaveableType = "news" | "post";

export function itemSaveKey(type: SaveableType, id: string): string {
	return `${type}:${id}`;
}

/** As many items as the API answers about in one request. */
const BATCH = 60;

const waiting = new Set<string>();
const asked = new Set<string>();
let timer: ReturnType<typeof setTimeout> | null = null;
/** Goes up on a reset, so an answer for the person before is dropped. */
let round = 0;

async function askFor(keys: string[]) {
	const mine = round;
	try {
		const { saved } = await apiGet<{ saved: string[] }>(
			`/api/library/items/check?ids=${encodeURIComponent(keys.join(","))}`
		);
		if (mine !== round) {
			return;
		}
		const found = new Set(saved);
		for (const key of keys) {
			// A press made while the answer was on its way wins.
			if (itemSaves.get(key) === undefined) {
				itemSaves.sync(key, found.has(key));
			}
		}
	} catch {
		// Asked again when a row of the item next comes on screen.
		if (mine === round) {
			for (const key of keys) {
				asked.delete(key);
			}
		}
	}
}

function flush() {
	timer = null;
	const keys = [...waiting];
	waiting.clear();
	for (let start = 0; start < keys.length; start += BATCH) {
		askFor(keys.slice(start, start + BATCH));
	}
}

/** Asks whether the signed-in person saved an item, once per page load. */
export function requestItemSave(key: string) {
	if (itemSaves.get(key) !== undefined || asked.has(key)) {
		return;
	}
	asked.add(key);
	waiting.add(key);
	timer ??= setTimeout(flush, 30);
}

/** The saves on their way, by key: what is wanted, and what is saved. */
const onTheWay = new Map<string, { saved: boolean; wanted: boolean }>();

async function send(key: string): Promise<void> {
	const save = onTheWay.get(key);
	if (!save) {
		return;
	}
	const { wanted } = save;
	const path = `/api/library/items/${key.replace(":", "/")}`;
	await (wanted ? apiPut(path) : apiDelete(path));
	save.saved = wanted;
	if (save.wanted !== wanted) {
		await send(key);
	}
}

/**
 * Saves an item or takes the save back. Every bookmark of it shows that at
 * once, and what the server holds when a request failed; the error is thrown
 * to whoever pressed first. Presses while a request is on its way wait, and
 * only the last of them is sent.
 */
export async function sendItemSave(key: string, saved: boolean): Promise<void> {
	const mine = round;
	itemSaves.set(key, saved);
	const open = onTheWay.get(key);
	if (open) {
		open.wanted = saved;
		return;
	}
	const save = { saved: !saved, wanted: saved };
	onTheWay.set(key, save);
	try {
		await send(key);
	} finally {
		onTheWay.delete(key);
		if (mine === round) {
			itemSaves.set(key, save.saved);
		}
	}
}

/** Forgets what was asked: for a sign-out, and for tests. */
export function resetItemSaves() {
	round += 1;
	waiting.clear();
	asked.clear();
	if (timer) {
		clearTimeout(timer);
		timer = null;
	}
}
