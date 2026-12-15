"use client";

import {
	DropDrawer,
	DropDrawerContent,
	DropDrawerItem,
	DropDrawerTrigger,
} from "@updatenight/ui/components/drop-drawer";
import { cn } from "@updatenight/ui/lib/utils";
import { Check, ChevronDown, ListFilter } from "lucide-react";
import Link from "next/link";

export interface DirectoryCategoryOption {
	/** The address of the list with this category (or none) chosen. */
	href: string;
	label: string;
	on: boolean;
}

/**
 * The category filter on a phone: one pill that names the chosen category
 * and opens every category in a bottom drawer. Each row is a link, so the
 * category stays in the URL like the pills it stands in for on wider screens.
 */
export function DirectoryCategoryDrawer({
	className,
	options,
}: {
	className?: string;
	options: readonly DirectoryCategoryOption[];
}) {
	const chosen = options.find((option) => option.on);
	const label = chosen?.label ?? "Every category";
	return (
		<DropDrawer>
			<DropDrawerTrigger
				aria-label={`Category: ${label}`}
				className={cn(
					"group/category inline-flex h-10 min-w-0 items-center gap-2 rounded-full bg-frame pr-3 pl-3.5 font-medium text-[14px] text-foreground outline-none transition-colors hover:bg-frame-hover focus-visible:ring-2 focus-visible:ring-ring aria-expanded:bg-frame-hover",
					className
				)}
			>
				<ListFilter
					aria-hidden="true"
					className="size-4 shrink-0 text-foreground/45"
				/>
				<span className="truncate">{label}</span>
				<ChevronDown
					aria-hidden="true"
					className="size-3.5 shrink-0 text-foreground/45 transition-transform duration-200 group-aria-expanded/category:rotate-180"
				/>
			</DropDrawerTrigger>
			<DropDrawerContent align="start" className="w-64 bg-popover/90">
				{options.map((option) => (
					<DropDrawerItem
						key={option.href}
						render={
							<Link
								aria-current={option.on ? "page" : undefined}
								href={option.href}
								scroll={false}
							/>
						}
					>
						<span className="truncate">{option.label}</span>
						{option.on && <Check aria-hidden="true" className="ml-auto" />}
					</DropDrawerItem>
				))}
			</DropDrawerContent>
		</DropDrawer>
	);
}
