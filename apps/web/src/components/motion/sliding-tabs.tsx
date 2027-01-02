"use client";

import { cn } from "@updatenight/ui/lib/utils";
import Link from "next/link";
import { useLayoutEffect, useRef } from "react";

export interface SlidingTab {
	href: string;
	label: string;
	value: string;
}

/**
 * A row of link tabs on one soft bar, where the dark pill slides to the
 * chosen tab (transitions.dev tabs sliding). The pill is measured from the
 * chosen tab, snaps into place on first paint and on resize, and tweens only
 * when the choice changes.
 */
export function SlidingTabs({
	active,
	label,
	onChoose,
	tabs,
}: {
	active: string;
	/** What the row chooses, for screen readers: "Sort the feed". */
	label: string;
	/**
	 * Take the choice in place instead of following the link: the pill slides
	 * at once and the page stays. A link opened in a new tab still works.
	 */
	onChoose?: (value: string) => void;
	tabs: readonly SlidingTab[];
}) {
	const bar = useRef<HTMLElement>(null);
	const pill = useRef<HTMLSpanElement>(null);
	const placed = useRef(false);
	// The tabs in their order: the pill moves when they swap places too.
	const order = tabs.map((tab) => tab.value).join(" ");
	// Four tabs or more sit closer on a phone, and scroll where they still
	// do not fit.
	const many = tabs.length > 3;

	// biome-ignore lint/correctness/useExhaustiveDependencies: the pill moves when the chosen tab or the order of the tabs changes
	useLayoutEffect(() => {
		const row = bar.current;
		const mark = pill.current;
		if (!(row && mark)) {
			return;
		}
		const place = (animate: boolean) => {
			const tab = row.querySelector<HTMLElement>('[aria-current="page"]');
			if (!tab) {
				mark.style.opacity = "0";
				return;
			}
			if (animate) {
				mark.removeAttribute("data-snap");
			} else {
				mark.setAttribute("data-snap", "");
			}
			mark.style.opacity = "1";
			mark.style.transform = `translateX(${tab.offsetLeft}px)`;
			mark.style.width = `${tab.offsetWidth}px`;
			if (!animate) {
				// Settle the snap before the next change can animate.
				mark.getBoundingClientRect();
				mark.removeAttribute("data-snap");
			}
		};
		place(placed.current);
		placed.current = true;
		// The observer reports once as soon as it starts; snapping then would
		// cut the slide short, so only later size changes snap the pill.
		let width = row.offsetWidth;
		const resize = new ResizeObserver(() => {
			if (row.offsetWidth !== width) {
				width = row.offsetWidth;
				place(false);
			}
		});
		resize.observe(row);
		return () => resize.disconnect();
	}, [active, order]);

	return (
		<nav
			aria-label={label}
			className={cn(
				"relative inline-flex items-center gap-1 rounded-full bg-frame p-1",
				many && "max-w-full overflow-x-auto [scrollbar-width:none]"
			)}
			data-tab-row=""
			ref={bar}
		>
			<span
				aria-hidden="true"
				className="un-tabs-pill absolute top-1 left-0 h-8 rounded-full bg-foreground opacity-0"
				data-snap=""
				ref={pill}
			/>
			{tabs.map((tab) => {
				const on = tab.value === active;
				return (
					<Link
						aria-current={on ? "page" : undefined}
						className={cn(
							"un-tab relative z-[1] inline-flex h-8 shrink-0 items-center rounded-full font-medium text-[14px] outline-none focus-visible:ring-2 focus-visible:ring-ring",
							many ? "px-2.5 sm:px-3.5" : "px-3.5",
							on
								? "text-background"
								: "text-foreground/65 hover:text-foreground"
						)}
						data-tab={tab.value}
						href={tab.href}
						key={tab.value}
						onClick={(event) => {
							if (
								!onChoose ||
								event.metaKey ||
								event.ctrlKey ||
								event.shiftKey ||
								event.button !== 0
							) {
								return;
							}
							event.preventDefault();
							if (!on) {
								onChoose(tab.value);
							}
						}}
						scroll={false}
					>
						{tab.label}
					</Link>
				);
			})}
		</nav>
	);
}
