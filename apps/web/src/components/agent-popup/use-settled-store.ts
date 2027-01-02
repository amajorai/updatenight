import { useCallback, useEffect, useState } from "react";
import {
	parseSettledStore,
	putSettled,
	SETTLED_STORAGE_KEY,
	type SettledAction,
	type SettledStore,
} from "./agent-actions";

/** The settled actions of this browser, read once and written on change. */
export function useSettledStore() {
	const [settled, setSettled] = useState<SettledStore>({});
	useEffect(() => {
		try {
			setSettled(
				parseSettledStore(window.localStorage.getItem(SETTLED_STORAGE_KEY))
			);
		} catch {
			// Storage is off: settled lines last for this page only.
		}
	}, []);
	const settle = useCallback((actionId: string, value: SettledAction) => {
		setSettled((current) => {
			const next = putSettled(current, actionId, value, Date.now());
			try {
				window.localStorage.setItem(SETTLED_STORAGE_KEY, JSON.stringify(next));
			} catch {
				// Kept in memory only.
			}
			return next;
		});
	}, []);
	return { settled, settle };
}
