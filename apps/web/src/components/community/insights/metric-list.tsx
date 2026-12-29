import type { InsightCompare, InsightMetric } from "@updatenight/types";
import { cn } from "@updatenight/ui/lib/utils";
import { Lock } from "lucide-react";

const number = new Intl.NumberFormat("en-US");

const COMPARE_LABEL: Record<InsightCompare, string> = {
	higher: "Higher",
	lower: "Lower",
	typical: "Typical",
};

/** One number of a list: its name and, on hover, what it counts. */
export interface MetricItem<Key extends string> {
	hint?: string;
	key: Key;
	label: string;
}

/**
 * Numbers next to the usual ones, as rows (a panel) or as tiles (a page).
 * Which numbers they are is up to the caller.
 */
export function MetricList<Key extends string>({
	items,
	metrics,
	tiles = false,
	typicalLabel,
}: {
	items: MetricItem<Key>[];
	metrics: Record<Key, InsightMetric>;
	tiles?: boolean;
	/** What the tag compares with, as "Your typical post". */
	typicalLabel: string;
}) {
	return (
		<dl
			className={cn(tiles && "grid grid-cols-2 gap-x-6 gap-y-8 sm:grid-cols-4")}
		>
			{items.map(({ hint, key, label }) => {
				const { compare, typical, value } = metrics[key];
				return (
					<div
						className={cn(
							"flex",
							tiles
								? "min-w-0 flex-col gap-3"
								: "items-baseline justify-between gap-3 py-1.5"
						)}
						key={key}
					>
						<dt
							className={
								tiles
									? "font-medium text-[14px] text-foreground"
									: "text-[14px] text-foreground/60"
							}
							title={hint}
						>
							{label}
						</dt>
						<dd className="flex items-baseline gap-2">
							<span
								className={cn(
									"text-foreground tabular-nums",
									tiles
										? "text-[32px] leading-none tracking-[-0.03em]"
										: "font-medium text-[15px]"
								)}
							>
								{number.format(value)}
							</span>
							{compare && (
								<span
									className={cn(
										"text-[12.5px]",
										compare === "higher"
											? "font-medium text-foreground"
											: "text-foreground/50"
									)}
									title={`${typicalLabel}: ${number.format(Math.round(typical ?? 0))} at the same age`}
								>
									{COMPARE_LABEL[compare]}
								</span>
							)}
						</dd>
					</div>
				);
			})}
		</dl>
	);
}

/** Tells the owner that the numbers are theirs alone. */
export function PrivateNote({
	children = "Only you can see these numbers.",
}: {
	children?: string;
}) {
	return (
		<p className="flex items-center gap-1.5 text-[12.5px] text-foreground/50">
			<Lock aria-hidden="true" className="size-3" />
			{children}
		</p>
	);
}
