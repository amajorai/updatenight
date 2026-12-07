"use client";

import { type ReactNode, useEffect, useRef } from "react";

/** The room kept above and below the rail. */
const GAP = 24;

/**
 * A side column that stays in view while the page scrolls. A rail shorter
 * than the window sticks to the top. A taller one scrolls with the page
 * until its last block is in view and sticks there, as the right column of
 * X does, so the column is never left empty and its end can always be read.
 */
export function StickyRail({
	children,
	className,
}: {
	children: ReactNode;
	className?: string;
}) {
	const rail = useRef<HTMLDivElement>(null);

	useEffect(() => {
		const element = rail.current;
		// The page scrolls inside <main>, not the window.
		const area = element?.closest("main");
		if (!(element && area)) {
			return;
		}
		const place = () => {
			const top = Math.min(GAP, area.clientHeight - element.offsetHeight - GAP);
			element.style.top = `${top}px`;
		};
		place();
		const observer = new ResizeObserver(place);
		observer.observe(element);
		observer.observe(area);
		return () => observer.disconnect();
	}, []);

	return (
		<div
			className={className}
			ref={rail}
			style={{ position: "sticky", top: GAP }}
		>
			{children}
		</div>
	);
}
