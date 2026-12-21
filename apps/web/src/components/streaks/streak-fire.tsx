"use client";

import { cn } from "@updatenight/ui/lib/utils";
import { FlameIcon } from "lucide-react";
import type { ReactNode } from "react";

import { Flame } from "./flame";
import { streakLabel, streakTier } from "./streak-tiers";
import "./streak-fire.css";

/**
 * Fire behind what it wraps for a streak: one flame in the tier's colour that
 * wraps its top and rises above it, taller as the streak grows (drawn by
 * flame-renderer.ts). It sizes itself to the element it wraps. Nothing for 0
 * or 1 day. Ported from titan.tf's StreakFire (titantf/titan,
 * apps/web/src/components/streaks/streak-fire.tsx). Styles: streak-fire.css.
 */
export function StreakFire({
	days,
	children,
	className,
}: {
	days: number;
	children: ReactNode;
	className?: string;
}) {
	return (
		<div className={cn("relative inline-flex shrink-0", className)}>
			<Flame days={days} />
			<div className="relative z-10">{children}</div>
		</div>
	);
}

/**
 * A round flame badge in the tier colour with the streak's fire round it.
 * With no streak it is a grey flame and no fire.
 */
export function StreakBadge({
	days,
	className,
}: {
	days: number;
	className?: string;
}) {
	const tier = streakTier(days);
	return (
		<StreakFire days={days}>
			<span
				className={cn(
					"streak-badge flex size-7 items-center justify-center rounded-full sm:size-8",
					className
				)}
				data-streak-tier={tier?.id ?? "zero"}
				title={tier ? streakLabel(days) : "No streak yet"}
			>
				<FlameIcon aria-hidden className="size-4" strokeWidth={2.5} />
			</span>
		</StreakFire>
	);
}
