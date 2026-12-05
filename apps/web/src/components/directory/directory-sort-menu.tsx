"use client";

import {
	DropdownMenu,
	DropdownMenuContent,
	DropdownMenuItem,
	DropdownMenuTrigger,
} from "@updatenight/ui/components/dropdown-menu";
import { cn } from "@updatenight/ui/lib/utils";
import { ArrowDownWideNarrow, Check, ChevronDown } from "lucide-react";
import Link from "next/link";

export interface DirectorySortOption {
	/** The address of the same list in this order. */
	href: string;
	label: string;
	value: string;
}

/**
 * The order of a directory list: one soft pill that names the order on
 * show and opens the others. Every order is a link, so each has its own
 * address and keeps the type, the view, the category and the search.
 */
export function DirectorySortMenu({
	className,
	options,
	sort,
}: {
	className?: string;
	options: readonly DirectorySortOption[];
	/** The order on show. */
	sort: string;
}) {
	const chosen = options.find((option) => option.value === sort) ?? options[0];
	if (!chosen) {
		return null;
	}
	return (
		<DropdownMenu>
			<DropdownMenuTrigger
				aria-label={`Sort: ${chosen.label}`}
				className={cn(
					"group/sort inline-flex h-10 shrink-0 items-center gap-2 rounded-full bg-frame pr-3 pl-3.5 font-medium text-[14px] text-foreground outline-none transition-colors hover:bg-frame-hover focus-visible:ring-2 focus-visible:ring-ring aria-expanded:bg-frame-hover",
					className
				)}
			>
				<ArrowDownWideNarrow
					aria-hidden="true"
					className="size-4 text-foreground/45"
				/>
				{chosen.label}
				<ChevronDown
					aria-hidden="true"
					className="size-3.5 text-foreground/45 transition-transform duration-200 group-aria-expanded/sort:rotate-180"
				/>
			</DropdownMenuTrigger>
			<DropdownMenuContent align="end" className="w-56 bg-popover/90">
				{options.map((option) => {
					const on = option.value === chosen.value;
					return (
						<DropdownMenuItem
							key={option.value}
							render={
								<Link
									aria-current={on ? "true" : undefined}
									href={option.href}
									scroll={false}
								/>
							}
						>
							{option.label}
							{on && <Check aria-hidden="true" className="ml-auto" />}
						</DropdownMenuItem>
					);
				})}
			</DropdownMenuContent>
		</DropdownMenu>
	);
}
