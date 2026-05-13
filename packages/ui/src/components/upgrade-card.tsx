import { cn } from "../lib/utils";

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
				{reason ??
					"Free plan: 3 searches per day. S$0.27/day billed yearly to unlock all."}
			</p>
			<div className="flex flex-col items-center justify-center gap-2 sm:flex-row">
				{onUpgrade && (
					<button
						className="rounded bg-[#F5C518] px-4 py-2 font-medium text-black text-xs transition-colors hover:bg-[#F5C518]/90"
						onClick={onUpgrade}
						type="button"
					>
						Get Pro
					</button>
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
