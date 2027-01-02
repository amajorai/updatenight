"use client";

import { cn } from "@updatenight/ui/lib/utils";
import Link from "next/link";
import type { ReactNode } from "react";
import { useCatalogCart } from "@/src/components/catalog-cart-provider";
import { pillClass } from "@/src/components/gallery/gallery-classes";
import { PageHeader } from "@/src/components/page-header";
import { STACKS_PATH, YOUR_STACK_PATH } from "@/src/lib/stack-redirects";

/** "3", or "99+" past that. */
export function stackCountLabel(count: number): string {
	return count > 99 ? "99+" : String(count);
}

/**
 * How many items your stack holds, as the rail's count badge: ink on the
 * page, or the page colour on a solid pill.
 */
export function StackCountChip({
	className,
	count,
	inverted = false,
}: {
	className?: string;
	count: number;
	inverted?: boolean;
}) {
	return (
		<span
			className={cn(
				"shrink-0 rounded-full px-2 py-0.5 font-semibold text-[12px] tabular-nums leading-4",
				inverted
					? "bg-background text-foreground"
					: "bg-foreground text-background",
				className
			)}
			data-count=""
		>
			<span className="sr-only">, </span>
			{stackCountLabel(count)}
			<span className="sr-only">{count === 1 ? " item" : " items"}</span>
		</span>
	);
}

/**
 * The head of the Stacks pages: the title, a line under it and the two tabs,
 * All stacks and Your stack. Your stack carries its count once it holds
 * something.
 */
export function StacksHeader({
	current,
	subtitle,
}: {
	current: "all" | "yours";
	subtitle: ReactNode;
}) {
	const { hydrated, items } = useCatalogCart();
	const count = hydrated ? items.length : 0;
	const tabs = [
		{ href: STACKS_PATH, key: "all", label: "All stacks" },
		{ href: YOUR_STACK_PATH, key: "yours", label: "Your stack" },
	] as const;
	return (
		<div>
			<PageHeader subtitle={subtitle} title="Stacks" />
			<nav
				aria-label="Stacks"
				className="mt-6 flex flex-wrap gap-2"
				data-tab-row=""
			>
				{tabs.map((tab) => {
					const on = tab.key === current;
					return (
						<Link
							aria-current={on ? "page" : undefined}
							className={pillClass(on)}
							data-tab={tab.key}
							href={tab.href}
							key={tab.key}
						>
							{tab.label}
							{tab.key === "yours" && count > 0 && (
								<StackCountChip count={count} inverted={on} />
							)}
						</Link>
					);
				})}
			</nav>
		</div>
	);
}
