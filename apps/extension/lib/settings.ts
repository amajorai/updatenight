// What the person chose on the options page. Kept in browser.storage.local,
// so it stays on this computer.

export interface Settings {
	/**
	 * Check each page against the directory and show the "On Update Night"
	 * card when it is listed. Sends the page address (no query, no #part).
	 */
	pageCard: boolean;
	/** Mark links to listed tools on a page. Sends up to 30 link addresses per page. */
	linkHints: boolean;
	/**
	 * Show Update Night on new tabs. Chrome only: Firefox does not let an
	 * extension hand a new tab back, so there it is a choice in Firefox itself.
	 */
	newTab: boolean;
}

export const DEFAULT_SETTINGS: Settings = {
	pageCard: true,
	linkHints: false,
	newTab: true,
};

const SETTINGS_KEY = "un_settings";
const DISMISSED_KEY = "un_card_dismissed";
/** A closed card stays closed for that entry this long. */
export const DISMISS_DAYS = 30;
const DAY_MS = 24 * 60 * 60 * 1000;

export function mergeSettings(stored: unknown): Settings {
	const value = typeof stored === "object" && stored !== null ? (stored as Partial<Settings>) : {};
	return {
		pageCard: typeof value.pageCard === "boolean" ? value.pageCard : DEFAULT_SETTINGS.pageCard,
		linkHints: typeof value.linkHints === "boolean" ? value.linkHints : DEFAULT_SETTINGS.linkHints,
		newTab: typeof value.newTab === "boolean" ? value.newTab : DEFAULT_SETTINGS.newTab,
	};
}

export async function getSettings(): Promise<Settings> {
	const result = await browser.storage.local.get(SETTINGS_KEY);
	return mergeSettings(result[SETTINGS_KEY]);
}

export async function setSettings(patch: Partial<Settings>): Promise<Settings> {
	const next = { ...(await getSettings()), ...patch };
	await browser.storage.local.set({ [SETTINGS_KEY]: next });
	return next;
}

/** Entry ids whose card was closed, with when, minus the ones closed too long ago. */
export function activeDismissals(stored: unknown, now: number): Record<string, number> {
	const out: Record<string, number> = {};
	if (typeof stored !== "object" || stored === null) return out;
	for (const [id, at] of Object.entries(stored as Record<string, unknown>)) {
		if (typeof at === "number" && now - at < DISMISS_DAYS * DAY_MS) out[id] = at;
	}
	return out;
}

export async function isCardDismissed(entryId: string, now = Date.now()): Promise<boolean> {
	const result = await browser.storage.local.get(DISMISSED_KEY);
	return entryId in activeDismissals(result[DISMISSED_KEY], now);
}

export async function dismissCard(entryId: string, now = Date.now()): Promise<void> {
	const result = await browser.storage.local.get(DISMISSED_KEY);
	const next = activeDismissals(result[DISMISSED_KEY], now);
	next[entryId] = now;
	await browser.storage.local.set({ [DISMISSED_KEY]: next });
}

export async function clearDismissals(): Promise<void> {
	await browser.storage.local.remove(DISMISSED_KEY);
}
