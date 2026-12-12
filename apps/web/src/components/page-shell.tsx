import { PAGE_FRAME, PAGE_TOP } from "@updatenight/ui/lib/site-nav";
import { cn } from "@updatenight/ui/lib/utils";
import type { ReactNode } from "react";

/**
 * The one page frame of the site. Every page, the feed and the footer start
 * and end on the same two lines: at most 1152px wide, 16px of side room on a
 * phone and 32px from 640px up. Use this (or `PageShell`) for the outer box
 * of a page; never a width of its own.
 */
export { PAGE_FRAME, PAGE_TOP } from "@updatenight/ui/lib/site-nav";

/**
 * The reading width inside the frame, for forms, account, settings and
 * other text pages. It sits on the left line of the frame, so its heading
 * lines up with every other page.
 */
export const PAGE_MEASURE = "max-w-3xl";

/**
 * `default`: the full frame (catalog, feed, news, detail pages, messages).
 * `narrow`: the frame with the reading width inside, on its left line.
 * `wide` is kept for old callers and is the full frame too.
 */
export type PageShellWidth = "default" | "narrow" | "wide";

/**
 * The page container. The root layout already renders `<main>`, so this is a
 * plain `<div>`; never nest a second `<main>`.
 */
export function PageShell({
	children,
	className,
	width = "default",
}: {
	children: ReactNode;
	className?: string;
	width?: PageShellWidth;
}) {
	if (width === "narrow") {
		return (
			<div className={cn(PAGE_FRAME, PAGE_TOP, "pb-8")}>
				<div className={cn(PAGE_MEASURE, className)}>{children}</div>
			</div>
		);
	}
	return (
		<div className={cn(PAGE_FRAME, PAGE_TOP, "pb-8", className)}>
			{children}
		</div>
	);
}
