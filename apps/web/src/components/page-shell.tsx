import { cn } from "@updatenight/ui/lib/utils";
import type { ReactNode } from "react";

const WIDTHS = {
	/** Forms, news, account and settings. */
	narrow: "max-w-3xl",
	/** Catalog, search, libraries, detail pages and publishers. */
	default: "max-w-6xl",
	/** Admin. */
	wide: "max-w-7xl",
} as const;

export type PageShellWidth = keyof typeof WIDTHS;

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
	return (
		<div
			className={cn(
				"mx-auto w-full px-4 py-8 sm:px-6",
				WIDTHS[width],
				className
			)}
		>
			{children}
		</div>
	);
}
