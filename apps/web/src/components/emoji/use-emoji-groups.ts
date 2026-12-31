"use client";

import { type EmojiGroup, loadEmojiGroups } from "@updatenight/types/emoji";
import { useCallback, useEffect, useState } from "react";

/** The list once it came, so the picker opens full the next time. */
let known: EmojiGroup[] | null = null;

export interface EmojiGroups {
	/** The list did not come. */
	failed: boolean;
	groups: EmojiGroup[] | null;
	retry: () => void;
}

/** The list of emoji, asked for only when a picker is on the screen. */
export function useEmojiGroups(): EmojiGroups {
	const [groups, setGroups] = useState(known);
	const [failed, setFailed] = useState(false);

	const load = useCallback(async () => {
		setFailed(false);
		try {
			known = await loadEmojiGroups();
			setGroups(known);
		} catch {
			setFailed(true);
		}
	}, []);

	useEffect(() => {
		if (!known) {
			load();
		}
	}, [load]);

	return { failed, groups, retry: load };
}
