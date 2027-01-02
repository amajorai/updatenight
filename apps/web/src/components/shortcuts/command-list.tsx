"use client";

import { useState } from "react";
import { shortcuts } from "@/src/lib/shortcuts/engine";
import { isFound, type ShortcutId, shortcutOf } from "@/src/lib/shortcuts/list";
import { ShortcutHint } from "./shortcut-keys";

/** What the search offers to do, before the pages it offers to open. */
const DEEDS: readonly ShortcutId[] = ["write", "help"];

/** What a person can do from the search, in the order of the list. */
function commandsNow(): ShortcutId[] {
	const ids = shortcuts.working("page");
	return [
		...ids.filter((id) => DEEDS.includes(id)),
		...ids.filter((id) => shortcutOf(id).path),
	];
}

/**
 * The commands under the box of Ctrl+K: write a post, see the shortcuts, or
 * open a page, each with the keys that do the same without the search.
 */
export function CommandList({
	onDone,
	query,
}: {
	/** Closes the search. */
	onDone: () => void;
	query: string;
}) {
	// What works cannot change while the search is over the page.
	const [ids] = useState(commandsNow);
	const found = ids.filter((id) => isFound(id, query));
	if (found.length === 0) {
		return null;
	}
	return (
		<ul
			aria-label="Commands"
			className="mt-2 max-h-[min(22rem,45vh)] overflow-y-auto overscroll-contain"
		>
			{found.map((id) => (
				<li key={id}>
					<button
						className="flex min-h-10 w-full items-center justify-between gap-4 rounded-xl px-4 text-left text-[14.5px] text-foreground/80 outline-none transition-colors hover:bg-foreground/5 hover:text-foreground focus-visible:bg-foreground/[0.08] focus-visible:text-foreground pointer-coarse:min-h-11"
						data-command={id}
						onClick={() => {
							onDone();
							// The page has the keys back once the search is gone.
							requestAnimationFrame(() => shortcuts.run(id));
						}}
						type="button"
					>
						{shortcutOf(id).label}
						<ShortcutHint id={id} />
					</button>
				</li>
			))}
		</ul>
	);
}
