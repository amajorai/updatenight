/**
 * Keeps the saved lists and the pages of the saved entries ready for offline.
 * The page only makes the list of URLs. The service worker fetches them (four
 * at a time, low priority, each checked against its own rules) and stores them
 * in the user scoped caches, which are purged when the signed-in user changes.
 */

import { apiGet } from "../api";
import { apiBase } from "../api-base";
import { sendToWorker, type WarmItem } from "./messages";
import { isOfflineNow } from "./online";

export const SAVED_WARM_LIMIT = 200;
export const SAVED_WARM_INTERVAL_MS = 6 * 3_600_000;
const LAST_WARM_KEY = "un-saved-warm-at";
const WARM_REPLY_TIMEOUT_MS = 120_000;
const IDLE_DELAY_MS = 3000;
const AFTER_SAVE_DELAY_MS = 1500;

/** The fields of a saved entry that its page address is built from. */
export interface SavedEntryRef {
	componentLibrarySlug?: string | null;
	componentSlug?: string | null;
	kind?: string | null;
	slug?: string | null;
}

const KIND_PATH: Record<string, string> = {
	"component-library": "/libraries",
	mcp: "/mcp",
	skill: "/skills",
	tool: "/tools",
};

/** The path of the detail page of a saved entry, or null when it has none. */
export function savedEntryPath(
	entry: SavedEntryRef | null | undefined
): string | null {
	if (!entry) {
		return null;
	}
	if (entry.kind === "component") {
		return entry.componentLibrarySlug && entry.componentSlug
			? `/libraries/${encodeURIComponent(entry.componentLibrarySlug)}/${encodeURIComponent(entry.componentSlug)}`
			: null;
	}
	const base = entry.kind ? KIND_PATH[entry.kind] : undefined;
	if (!(base && entry.slug)) {
		return null;
	}
	return `${base}/${encodeURIComponent(entry.slug)}`;
}

/**
 * What the worker is asked to keep: the Saved page, the two saved lists of
 * the API and at most 200 entry pages, newest save first (the order the API
 * gives them in).
 */
export function planSavedWarm(input: {
	apiOrigin: string | null;
	entries: readonly (SavedEntryRef | null | undefined)[];
	origin: string;
}): WarmItem[] {
	const items: WarmItem[] = [{ kind: "page", url: `${input.origin}/library` }];
	if (input.apiOrigin) {
		items.push(
			{ kind: "data", url: `${input.apiOrigin}/api/library` },
			{ kind: "data", url: `${input.apiOrigin}/api/library/collections` }
		);
	}
	const seen = new Set<string>();
	for (const entry of input.entries) {
		const path = savedEntryPath(entry);
		if (!path || seen.has(path)) {
			continue;
		}
		if (seen.size >= SAVED_WARM_LIMIT) {
			break;
		}
		seen.add(path);
		items.push({ kind: "saved", url: `${input.origin}${path}` });
	}
	return items;
}

/** Whether a warm-up may start now. `force` is set after a save. */
export function shouldWarmSaved(input: {
	force?: boolean;
	lastAt: number | null;
	now: number;
	online: boolean;
	saveData: boolean;
}): boolean {
	if (!input.online || input.saveData) {
		return false;
	}
	if (input.force || input.lastAt === null) {
		return true;
	}
	const age = input.now - input.lastAt;
	// A clock that was set back must not stop the warm-up for good.
	return age < 0 || age >= SAVED_WARM_INTERVAL_MS;
}

function readLastWarm(): number | null {
	try {
		const value = Number(localStorage.getItem(LAST_WARM_KEY));
		return Number.isFinite(value) && value > 0 ? value : null;
	} catch {
		return null;
	}
}

function saveDataIsOn(): boolean {
	const connection = (
		navigator as Navigator & { connection?: { saveData?: boolean } }
	).connection;
	return connection?.saveData === true;
}

function apiOrigin(): string | null {
	try {
		const value = apiBase();
		return value ? new URL(value).origin : null;
	} catch {
		return null;
	}
}

let running = false;

/**
 * Asks the worker to keep the saved items ready. Does nothing without a
 * connection, on data saver, or when the last run is less than 6 hours old
 * (unless `force`). Never rejects. Resolves to the number of URLs asked for.
 */
export async function warmSavedItems(force = false): Promise<number> {
	if (running || typeof window === "undefined") {
		return 0;
	}
	if (
		!shouldWarmSaved({
			force,
			lastAt: readLastWarm(),
			now: Date.now(),
			online: !isOfflineNow(),
			saveData: saveDataIsOn(),
		})
	) {
		return 0;
	}
	running = true;
	try {
		const saves =
			await apiGet<{ entryId?: SavedEntryRef | null }[]>("/api/library");
		const items = planSavedWarm({
			apiOrigin: apiOrigin(),
			entries: saves.map((save) => save.entryId),
			origin: window.location.origin,
		});
		try {
			localStorage.setItem(LAST_WARM_KEY, String(Date.now()));
		} catch {
			// No storage: the next load tries again, the worker skips fresh copies.
		}
		await sendToWorker({ type: "un:warm", items }, WARM_REPLY_TIMEOUT_MS);
		return items.length;
	} catch {
		return 0;
	} finally {
		running = false;
	}
}

/** Starts the warm-up when the browser is idle. Returns the cancel function. */
export function warmSavedItemsWhenIdle(force = false): () => void {
	if (typeof window === "undefined") {
		return () => undefined;
	}
	const timer = window.setTimeout(
		() => {
			const idle = (
				window as Window & {
					requestIdleCallback?: (run: () => void) => number;
				}
			).requestIdleCallback;
			const run = () => {
				warmSavedItems(force).catch(() => undefined);
			};
			if (idle) {
				idle(run);
			} else {
				run();
			}
		},
		force ? AFTER_SAVE_DELAY_MS : IDLE_DELAY_MS
	);
	return () => window.clearTimeout(timer);
}

/** Forget the time of the last warm-up (after a purge the copies are gone). */
export function forgetSavedWarm(): void {
	try {
		localStorage.removeItem(LAST_WARM_KEY);
	} catch {
		// Nothing to forget.
	}
}
