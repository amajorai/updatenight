"use client";

import { type BackSteps, createBackSteps } from "@updatenight/ui/lib/back-step";
import { useEffect, useId, useRef } from "react";

let steps: BackSteps | null = null;

/**
 * React hands out the same ids again after a reload, and the history keeps the
 * ones from before. Without this, Back could open a sheet that only has the id
 * of one that was open when the page was reloaded.
 */
const PAGE_LOAD = Date.now().toString(36);

function backSteps(): BackSteps {
	steps ??= createBackSteps(window);
	return steps;
}

/**
 * Gives a phone sheet its own Back step (see lib/back-step.ts): opening it
 * adds a history entry, Back closes it, Forward opens it again, and closing
 * it any other way takes the entry off. `enabled` is false where the sheet
 * is not a phone sheet (a dropdown or a dialog from 640px up).
 */
export function useBackStep(
	enabled: boolean,
	open: boolean,
	setOpen: (open: boolean) => void
) {
	const id = `${PAGE_LOAD}${useId()}`;
	const now = useRef({ enabled, open, setOpen });
	now.current = { enabled, open, setOpen };

	useEffect(() => {
		if (!enabled) {
			return;
		}
		return backSteps().attach(id, {
			isOpen: () => now.current.enabled && now.current.open,
			setOpen: (next) => now.current.setOpen(next),
		});
	}, [enabled, id]);

	useEffect(() => {
		if (!(enabled && open)) {
			return;
		}
		const all = backSteps();
		all.opened(id);
		return () => all.closed(id);
	}, [enabled, open, id]);
}
