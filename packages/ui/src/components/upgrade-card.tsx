import { freePlanUpgradeReason } from "@updatenight/config/pricing-tiers";
import { cn } from "../lib/utils";
import { Button } from "./button";

interface UpgradeCardProps {
	className?: string;
	matchCount?: number;
	onUpgrade?: () => void;
	reason?: string;
	resetTime?: string;
}

export function UpgradeCard({
	matchCount,
	reason,
	className,
	onUpgrade,
	resetTime,
}: UpgradeCardProps) {
	return (
		<div
			className={cn("rounded-md bg-foreground/5 p-6 text-center", className)}
		>
			{matchCount !== undefined && (
				<p className="mb-1 text-foreground/60 text-sm tabular-nums">
					+{matchCount} more {matchCount === 1 ? "match" : "matches"} behind the
					paywall
				</p>
			)}
			<p className="mb-4 text-foreground/40 text-xs">
				{reason ?? freePlanUpgradeReason()}
			</p>
			<div className="flex flex-col items-center justify-center gap-2 sm:flex-row">
				{onUpgrade && (
					<Button onClick={onUpgrade} size="sm" type="button" variant="default">
						Get Pro
					</Button>
				)}
				{resetTime && (
					<span className="text-foreground/40 text-xs">
						Try again at {resetTime} UTC
					</span>
				)}
			</div>
		</div>
	);
}
