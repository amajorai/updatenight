import { addRecentEmoji, SKIN_TONES } from "@updatenight/types/emoji";

/**
 * The recently used emoji and the skin tone of this device. They are no
 * account data, so they stay in the browser's own storage.
 */

const RECENT_KEY = "un:emoji:recent";
const TONE_KEY = "un:emoji:tone";

/** A browser that blocks storage still gets the picker, without a memory. */
function read(key: string): string | null {
	try {
		return window.localStorage.getItem(key);
	} catch {
		return null;
	}
}

function write(key: string, value: string) {
	try {
		window.localStorage.setItem(key, value);
	} catch {
		// Storage is full or blocked: the emoji was still picked.
	}
}

export function recentEmoji(): string[] {
	try {
		const saved: unknown = JSON.parse(read(RECENT_KEY) ?? "[]");
		return Array.isArray(saved)
			? saved.filter((one): one is string => typeof one === "string")
			: [];
	} catch {
		return [];
	}
}

export function rememberEmoji(emoji: string) {
	write(RECENT_KEY, JSON.stringify(addRecentEmoji(recentEmoji(), emoji)));
}

export function savedSkinTone(): string {
	const saved = read(TONE_KEY) ?? "";
	return SKIN_TONES.some((tone) => tone.id === saved) ? saved : "";
}

export function saveSkinTone(tone: string) {
	write(TONE_KEY, tone);
}
