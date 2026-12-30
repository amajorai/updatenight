import { apiGet } from "@/src/lib/api";
import { entrySaves } from "@/src/lib/live-state";

// Which of the tools on screen the signed-in person saved. A list comes from
// a shared cache and does not know, so its cards ask here after a load, and
// the cards that ask in the same moment share one request.

interface SavedEntry {
	collectionIds?: string[];
	entryId: string;
	saveId: string;
}

/** As many entries as the API answers about in one request. */
const BATCH = 60;

const waiting = new Set<string>();
const asked = new Set<string>();
let timer: ReturnType<typeof setTimeout> | null = null;
/** Goes up on a reset, so an answer for the person before is dropped. */
let round = 0;

async function askFor(ids: string[]) {
	const mine = round;
	try {
		const { saves } = await apiGet<{ saves: SavedEntry[] }>(
			`/api/library/saves/check?entryIds=${encodeURIComponent(ids.join(","))}`
		);
		if (mine !== round) {
			return;
		}
		const found = new Map(saves.map((save) => [save.entryId, save]));
		for (const id of ids) {
			// A save or unsave made while the answer was on its way wins.
			if (entrySaves.get(id) === undefined) {
				const save = found.get(id);
				entrySaves.sync(id, {
					collectionIds: save?.collectionIds ?? [],
					saved: save !== undefined,
					saveId: save?.saveId ?? null,
				});
			}
		}
	} catch {
		// Asked again when a card of the entry next comes on screen.
		if (mine === round) {
			for (const id of ids) {
				asked.delete(id);
			}
		}
	}
}

function flush() {
	timer = null;
	const ids = [...waiting];
	waiting.clear();
	for (let start = 0; start < ids.length; start += BATCH) {
		askFor(ids.slice(start, start + BATCH));
	}
}

/** Asks whether the signed-in person saved an entry, once per page load. */
export function requestSaved(entryId: string) {
	if (entrySaves.get(entryId) !== undefined || asked.has(entryId)) {
		return;
	}
	asked.add(entryId);
	waiting.add(entryId);
	timer ??= setTimeout(flush, 30);
}

/** Forgets what was asked: for a sign-out, and for tests. */
export function resetSavedLookup() {
	round += 1;
	waiting.clear();
	asked.clear();
	if (timer) {
		clearTimeout(timer);
		timer = null;
	}
}
