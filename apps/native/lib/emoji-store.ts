import { addRecentEmoji } from "@updatenight/types/emoji";
import * as SecureStore from "expo-secure-store";

import { parseRecentEmoji, parseSkinTone } from "./emoji-grid";

const RECENT_KEY = "updatenight_recent_emoji";
const TONE_KEY = "updatenight_skin_tone";

export interface KeptEmoji {
	recent: string[];
	tone: string;
}

/** Still right for this run when the phone cannot keep it. */
let kept: KeptEmoji | null = null;

async function readKey(key: string): Promise<string | null> {
	try {
		return await SecureStore.getItemAsync(key);
	} catch {
		return null;
	}
}

async function writeKey(key: string, value: string): Promise<void> {
	try {
		await SecureStore.setItemAsync(key, value);
	} catch {
		// The choice still counts until the app closes.
	}
}

/** The recently used emoji and the skin tone of this phone. */
export async function readKeptEmoji(): Promise<KeptEmoji> {
	if (!kept) {
		const [recent, tone] = await Promise.all([
			readKey(RECENT_KEY),
			readKey(TONE_KEY),
		]);
		kept ??= { recent: parseRecentEmoji(recent), tone: parseSkinTone(tone) };
	}
	return kept;
}

export async function keepRecentEmoji(emoji: string): Promise<void> {
	const now = await readKeptEmoji();
	const recent = addRecentEmoji(now.recent, emoji);
	kept = { ...now, recent };
	await writeKey(RECENT_KEY, JSON.stringify(recent));
}

export async function keepSkinTone(tone: string): Promise<void> {
	kept = { ...(await readKeptEmoji()), tone };
	await writeKey(TONE_KEY, tone);
}
