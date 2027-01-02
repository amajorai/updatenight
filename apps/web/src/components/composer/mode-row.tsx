"use client";

import { cn } from "@updatenight/ui/lib/utils";
import type { KeyboardEvent, ReactNode } from "react";
import { useRef } from "react";
import { ShortcutHint } from "@/src/components/shortcuts/shortcut-keys";
import type { DockMode, DockTab } from "./composer-model";

/** The id of a tab's panel, for `aria-controls`. */
export function modePanelId(dockId: string, mode: DockMode): string {
	return `${dockId}-${mode}`;
}

/**
 * The quiet row of text tabs at the top of the open dock: the active one on
 * a muted fill, the rest muted text, and a small Tab hint at the far right,
 * as Tab in an empty box opens the next mode, and leaves the dock after the
 * last one. Left and Right move between tabs.
 * `actions`, the drafts of a new post, sit in front of the hint, and `end`,
 * the size of the composer, after it.
 */
export function ModeRow({
	actions,
	active,
	dockId,
	end,
	onChoose,
	tabs,
}: {
	actions?: ReactNode;
	active: DockMode;
	dockId: string;
	end?: ReactNode;
	onChoose: (mode: DockMode) => void;
	tabs: DockTab[];
}) {
	const row = useRef<HTMLDivElement>(null);

	function move(event: KeyboardEvent<HTMLDivElement>) {
		const step = { ArrowLeft: -1, ArrowRight: 1 }[event.key];
		if (!step) {
			return;
		}
		event.preventDefault();
		const index = tabs.findIndex((tab) => tab.mode === active);
		const next = tabs[(index + step + tabs.length) % tabs.length];
		if (!next) {
			return;
		}
		onChoose(next.mode);
		row.current
			?.querySelector<HTMLButtonElement>(`[data-mode="${next.mode}"]`)
			?.focus();
	}

	return (
		<div className="motion-safe:fade-in flex items-center gap-1 motion-safe:animate-in motion-safe:duration-120">
			<div
				aria-label="Composer mode"
				className="flex items-center gap-0.5"
				onKeyDown={move}
				ref={row}
				role="tablist"
			>
				{tabs.map((tab) => {
					const selected = tab.mode === active;
					return (
						<button
							aria-controls={modePanelId(dockId, tab.mode)}
							aria-selected={selected}
							className={cn(
								"inline-flex h-8 items-center rounded-lg px-2.5 text-[14px] outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring max-[359px]:px-1.5 max-[399px]:px-2 max-[359px]:text-[13px]",
								selected
									? "bg-muted font-medium text-foreground"
									: "text-foreground/60 hover:text-foreground"
							)}
							data-mode={tab.mode}
							id={`${modePanelId(dockId, tab.mode)}-tab`}
							key={tab.mode}
							onClick={() => onChoose(tab.mode)}
							// Keep the cursor in the box when a tab is clicked.
							onMouseDown={(event) => event.preventDefault()}
							role="tab"
							tabIndex={selected ? 0 : -1}
							type="button"
						>
							{tab.label}
						</button>
					);
				})}
			</div>
			<div className="ml-auto flex items-center gap-1 max-[359px]:gap-0">
				{actions}
				<ShortcutHint className="max-md:hidden" id="composer.mode" />
				{end}
			</div>
		</div>
	);
}
