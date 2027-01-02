"use client";

import { TabsContent } from "@updatenight/ui/components/tabs";
import { cn } from "@updatenight/ui/lib/utils";
import type { ReactNode } from "react";
import { TabSlide } from "./tab-slide";

/**
 * The panels of `Tabs` (packages/ui), which slide with the tabs on a phone.
 * The `Tabs` around them keep the chosen value and carry `data-swipe-tabs`.
 */
export function TabPanels({
	className,
	name,
	panels,
	value,
}: {
	className?: string;
	/** The name of the slide, one per set of tabs. */
	name: string;
	panels: { content: ReactNode; value: string }[];
	value: string;
}) {
	return (
		<TabSlide
			className="min-w-0"
			name={name}
			peek={(beside) => (
				<div className={cn("text-sm", className)}>
					{panels.find((panel) => panel.value === beside)?.content}
				</div>
			)}
			value={value}
		>
			{panels.map((panel) => (
				<TabsContent
					className={className}
					key={panel.value}
					value={panel.value}
				>
					{panel.content}
				</TabsContent>
			))}
		</TabSlide>
	);
}
