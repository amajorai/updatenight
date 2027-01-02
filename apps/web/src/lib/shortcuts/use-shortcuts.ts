"use client";

import { useEffect, useRef, useSyncExternalStore } from "react";
import { type ShortcutAction, shortcuts } from "./engine";
import type { ShortcutId } from "./list";

/**
 * What a component does for shortcuts while it is on the page. An empty
 * action, `{}`, is for keys that it handles itself: they are then in the list
 * behind "?". False leaves the shortcut out.
 */
type Actions = Partial<
	Record<ShortcutId, ShortcutAction | (() => unknown) | false | undefined>
>;

/** An action that reads what the component does at the key press itself. */
function actionFor(read: () => Actions[ShortcutId]): ShortcutAction {
	const now = (): ShortcutAction => {
		const action = read();
		return typeof action === "function" ? { run: action } : action || {};
	};
	const works = () => now().works?.() !== false;
	return now().run ? { run: (event) => now().run?.(event), works } : { works };
}

export function useShortcuts(actions: Actions): void {
	const latest = useRef(actions);
	latest.current = actions;
	// The same ids keep their places; what they do is read at the key press.
	const ids = (Object.keys(actions) as ShortcutId[])
		.filter((id) => actions[id])
		.join(" ");
	useEffect(() => {
		if (!ids) {
			return;
		}
		const stops = (ids.split(" ") as ShortcutId[]).map((id) =>
			shortcuts.add(
				id,
				actionFor(() => latest.current[id])
			)
		);
		return () => {
			for (const stop of stops) {
				stop();
			}
		};
	}, [ids]);
}

const MAC = /Mac|iPhone|iPad/;
const stays = () => () => undefined;

/** Whether the keys are those of a Mac. False on the server. */
export function useIsMac(): boolean {
	return useSyncExternalStore(
		stays,
		() => MAC.test(navigator.platform),
		() => false
	);
}
