"use client";

import type { FollowState, FollowTargetKind } from "@updatenight/types";
import { cn } from "@updatenight/ui/lib/utils";
import { useEffect } from "react";
import { useFollow } from "./follow-bar";

const SHAPE =
	"inline-flex h-8 min-w-23 shrink-0 items-center justify-center rounded-full px-3.5 font-medium text-[13px] pointer-coarse:min-h-11";

/**
 * The small Follow button of a card or a row. It keeps its place while the
 * state loads, so nothing beside it moves, and is not there on your own card.
 */
export function FollowToggle({
	initial,
	kind,
	name,
	onChange,
	onSaved,
	targetKey,
}: {
	/** The viewer's own state, when it is known; else it is read. */
	initial?: FollowState;
	kind: FollowTargetKind;
	/** Who the button follows, for screen readers. */
	name: string;
	/** The state each time the server has settled it. */
	onChange?: (followed: boolean) => void;
	/** After the server has saved a press. */
	onSaved?: () => void;
	/** The handle of a person, the slug of a publisher, or a topic's key. */
	targetKey: string;
}) {
	const { busy, state, toggle } = useFollow({
		initial: initial ?? null,
		kind,
		known: Boolean(initial),
		name,
		onSaved,
		// Until the session is known the press asks the API, which knows.
		signedInHint: true,
		targetKey,
	});
	const settled = state && !busy ? state.followed : null;
	useEffect(() => {
		if (settled !== null) {
			onChange?.(settled);
		}
	}, [onChange, settled]);

	if (!state) {
		return <span aria-hidden="true" className={cn(SHAPE, "invisible")} />;
	}
	if (state.own) {
		return null;
	}
	const label = state.followed ? "Following" : "Follow";
	return (
		<button
			aria-busy={busy}
			aria-label={`${label} ${name}`}
			aria-pressed={state.followed}
			className={cn(
				SHAPE,
				"outline-none transition-[background-color,opacity] focus-visible:ring-2 focus-visible:ring-ring",
				state.followed
					? "bg-frame text-foreground hover:bg-frame-hover"
					: "bg-foreground text-background hover:opacity-85"
			)}
			onClick={(event) => {
				// A card can stand inside a row that is a link itself.
				event.stopPropagation();
				toggle();
			}}
			type="button"
		>
			{label}
		</button>
	);
}
