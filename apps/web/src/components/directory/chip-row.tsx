"use client";

import { type ReactNode, useEffect, useRef } from "react";

/**
 * A row of filter pills that scrolls sideways on phones. The chosen pill
 * (aria-current) is scrolled into view, so a link such as ?type=mcp opens
 * with its pill showing instead of off the edge of the screen.
 */
export function ChipRow({
	active,
	children,
	className,
	label,
	tabs = false,
}: {
	/** Changes whenever the chosen pill changes. */
	active?: string;
	children: ReactNode;
	className?: string;
	label: string;
	/** What is under the row slides with it on a phone (motion/tab-slide). */
	tabs?: boolean;
}) {
	const ref = useRef<HTMLElement>(null);

	useEffect(() => {
		const row = ref.current;
		const chosen = row?.querySelector<HTMLElement>("[aria-current]");
		if (
			!(row && chosen) ||
			row.scrollWidth <= row.clientWidth ||
			row.dataset.sliding
		) {
			return;
		}
		const left =
			chosen.getBoundingClientRect().left -
			row.getBoundingClientRect().left +
			row.scrollLeft;
		const right = left + chosen.offsetWidth;
		if (left < row.scrollLeft || right > row.scrollLeft + row.clientWidth) {
			row.scrollLeft = Math.max(0, left - 16);
		}
	}, [active]);

	return (
		<nav
			aria-label={label}
			className={className}
			data-tab-row={tabs ? "" : undefined}
			ref={ref}
		>
			{children}
		</nav>
	);
}
