"use client";

import { Badge } from "@updatenight/ui/components/badge";
import type * as React from "react";

/** Badges shown in a cell, with a "+N" badge for the ones that do not fit. */
export function CellBadgeList({
	children,
	hiddenCount,
}: {
	children: React.ReactNode;
	hiddenCount: number;
}) {
	return (
		<div className="flex flex-wrap items-center gap-1 overflow-hidden">
			{children}
			{hiddenCount > 0 && (
				<Badge className="px-1.5 py-px text-muted-foreground" variant="outline">
					+{hiddenCount}
				</Badge>
			)}
		</div>
	);
}
