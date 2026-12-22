"use client";

import { useTimeZone } from "@updatenight/ui/components/time-zone";
import {
	Tooltip,
	TooltipContent,
	TooltipTrigger,
} from "@updatenight/ui/components/tooltip";
import { cn } from "@updatenight/ui/lib/utils";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { exactTime, timeAgo } from "@/src/lib/time-ago";

/** How often the times on a page are worked out again. */
const TICK_MS = 30_000;
/** How long a tap keeps the full date up; a finger has no hover to end it. */
const TAP_SHOW_MS = 2600;

// One clock for every time on the page, running only while one is shown.
const listeners = new Set<() => void>();
let clock = Date.now();
let timer: ReturnType<typeof setInterval> | undefined;

function subscribe(listener: () => void) {
	if (listeners.size === 0) {
		clock = Date.now();
		timer = setInterval(() => {
			clock = Date.now();
			for (const each of listeners) {
				each();
			}
		}, TICK_MS);
	}
	listeners.add(listener);
	return () => {
		listeners.delete(listener);
		if (listeners.size === 0) {
			clearInterval(timer);
		}
	};
}

const readClock = () => clock;
const noClock = () => null;

/**
 * A moment as time ago ("3h ago"), kept current while it is on the page. The
 * full date and time, in the reader's own time zone, shows on hover and for
 * a moment after a tap; `dateTime` carries it for screen readers. It sits
 * above a card's stretched link so the pointer reaches it.
 */
export function TimeAgo({
	className,
	value,
}: {
	className?: string;
	/** The moment, as an ISO date. */
	value: string;
}) {
	// The server and the first browser pass have no shared clock; the browser's
	// own takes over right after.
	const now = useSyncExternalStore(subscribe, readClock, noClock);
	const { zone } = useTimeZone();
	const [open, setOpen] = useState(false);
	const tapTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
	useEffect(() => () => clearTimeout(tapTimer.current), []);

	const label = timeAgo(value, now ?? Date.now());
	if (!label) {
		return null;
	}

	return (
		<Tooltip onOpenChange={setOpen} open={open}>
			<TooltipTrigger
				closeOnClick={false}
				delay={120}
				render={
					<time
						className={cn("relative z-10 shrink-0 cursor-default", className)}
						dateTime={value}
						onPointerDown={(event) => {
							if (event.pointerType === "mouse") {
								return;
							}
							setOpen(true);
							clearTimeout(tapTimer.current);
							tapTimer.current = setTimeout(() => setOpen(false), TAP_SHOW_MS);
						}}
					/>
				}
			>
				{/* The server's words stay until the browser's clock is in; the
				new key then swaps them for the browser's own. */}
				<span
					key={now === null ? "server" : "browser"}
					suppressHydrationWarning
				>
					{label}
				</span>
			</TooltipTrigger>
			{now !== null && (
				<TooltipContent>{exactTime(value, zone)}</TooltipContent>
			)}
		</Tooltip>
	);
}
