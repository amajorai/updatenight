"use client";

import {
	HoverCard,
	HoverCardContent,
	HoverCardTrigger,
} from "@updatenight/ui/components/hover-card";
import Link from "next/link";
import { type KeyboardEvent, type ReactNode, useRef } from "react";
import { cardMove, cardStops } from "./card-keys";
import { HoverBody } from "./hover-bodies";
import type { HoverTarget } from "./hover-data";

/** How long the pointer rests on a name before its card opens, as on X. */
const OPEN_DELAY = 500;
const CLOSE_DELAY = 200;

/**
 * A link that shows a card with more about what it links to when the mouse
 * rests on it (or the keyboard focuses it): a person, a publisher, a tool or
 * a news story, as X does for profiles. A tap on a phone still just opens the
 * link. Tab goes from the link into the open card and on after it. The card asks the API only when it opens, once per thing per visit.
 *
 * With no `href` the trigger is a plain span, for words inside a bigger link
 * (a feed row's headline) so the card opens only on the words themselves.
 */
export function HoverPreview({
	"aria-hidden": ariaHidden,
	"aria-label": ariaLabel,
	align = "start",
	children,
	className,
	external,
	href,
	side = "bottom",
	tabIndex,
	target,
}: {
	"aria-hidden"?: boolean;
	"aria-label"?: string;
	align?: "center" | "end" | "start";
	children: ReactNode;
	className?: string;
	/** Opens in a new tab, for a story on its own site. */
	external?: boolean;
	href?: string;
	side?: "bottom" | "left" | "right" | "top";
	tabIndex?: number;
	target: HoverTarget;
}) {
	const link = useRef<HTMLAnchorElement>(null);
	const card = useRef<HTMLDivElement>(null);

	function moveFocus(event: KeyboardEvent, inCard: boolean) {
		const stops = cardStops(card.current);
		const at = inCard
			? stops.indexOf(document.activeElement as HTMLElement)
			: -1;
		if (inCard && at < 0) {
			return;
		}
		const { key, shiftKey } = event;
		const move = cardMove({ at, count: stops.length, key, shiftKey });
		if (!move) {
			return;
		}
		if (typeof move === "object") {
			event.preventDefault();
			stops[move.stop]?.focus();
			return;
		}
		if (move === "trigger" && key === "Tab") {
			event.preventDefault();
		}
		// Leaving, the browser's own Tab goes on from here.
		link.current?.focus();
	}

	let trigger = <span />;
	if (href && external) {
		// The children are passed in by HoverCardTrigger below.
		// biome-ignore lint/a11y/useAnchorContent: render prop; content comes from children
		trigger = <a href={href} rel="noopener noreferrer" target="_blank" />;
	} else if (href) {
		trigger = <Link href={href} />;
	}
	return (
		<HoverCard>
			<HoverCardTrigger
				aria-hidden={ariaHidden}
				aria-label={ariaLabel}
				className={className}
				closeDelay={CLOSE_DELAY}
				data-hover-card={target.type}
				delay={OPEN_DELAY}
				onKeyDown={(event) => moveFocus(event, false)}
				ref={link}
				render={trigger}
				tabIndex={tabIndex}
			>
				{children}
			</HoverCardTrigger>
			<HoverCardContent
				align={align}
				className="pointer-coarse:hidden w-80 overflow-hidden p-0"
				onKeyDown={(event) => moveFocus(event, true)}
				ref={card}
				side={side}
				sideOffset={8}
			>
				<HoverBody target={target} />
			</HoverCardContent>
		</HoverCard>
	);
}
