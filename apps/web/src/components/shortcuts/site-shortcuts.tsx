"use client";

import { useEffect, useState } from "react";
import { shortcuts } from "@/src/lib/shortcuts/engine";
import type { ShortcutId } from "@/src/lib/shortcuts/list";
import { topLayer } from "@/src/lib/shortcuts/place";
import {
	actOnItem,
	hasAction,
	hasRows,
	type ItemAction,
	moveChoice,
} from "@/src/lib/shortcuts/rows";
import type { Direction } from "@/src/lib/shortcuts/steps";
import { useShortcuts } from "@/src/lib/shortcuts/use-shortcuts";
import { ShortcutsDialog } from "./shortcuts-dialog";

const ARROWS: Record<string, Direction> = {
	ArrowDown: "down",
	ArrowLeft: "left",
	ArrowRight: "right",
	ArrowUp: "up",
};

function move(direction: Direction) {
	return { run: () => moveChoice(direction), works: hasRows };
}

function act(action: ItemAction) {
	return { run: () => actOnItem(action), works: () => hasAction(action) };
}

/**
 * The shortcuts of every page: the one listener, the keys of a list and its
 * items, and the list behind "?". The header holds it. The places to go are
 * the rail's (use-go-shortcuts.ts), and the composer, the article editor and
 * the video player add their own.
 */
export function SiteShortcuts({ onSearch }: { onSearch: () => void }) {
	// What works on the page, from when the list was opened.
	const [ids, setIds] = useState<readonly ShortcutId[]>([]);
	const [open, setOpen] = useState(false);

	useEffect(() => shortcuts.listen(document), []);
	useShortcuts({
		help: () => {
			setIds(shortcuts.working(topLayer()));
			setOpen(true);
		},
		"item.like": act("like"),
		"item.save": act("save"),
		"list.arrows": {
			run: (event) => {
				const direction = ARROWS[event?.key ?? ""];
				return direction !== undefined && moveChoice(direction);
			},
			works: hasRows,
		},
		"list.next": move("next"),
		// The focus is on the link of the chosen item, so the browser opens it.
		"list.open": { works: hasRows },
		"list.previous": move("previous"),
		search: onSearch,
	});

	return <ShortcutsDialog ids={ids} onOpenChange={setOpen} open={open} />;
}
