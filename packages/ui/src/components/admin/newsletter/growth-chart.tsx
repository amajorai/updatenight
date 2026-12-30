"use client";

import type { SubscriberGrowthPoint } from "@updatenight/types/newsletter";
import {
	type ChartConfig,
	ChartContainer,
	ChartTooltip,
} from "@updatenight/ui/components/chart";
import { CHART_COLORS } from "@updatenight/ui/lib/chart-colors";
import { Area, AreaChart, CartesianGrid, XAxis, YAxis } from "recharts";
import { formatCount, formatDay, plural } from "./newsletter-format";

const CONFIG = {
	active: { label: "Readers", theme: CHART_COLORS.green },
} satisfies ChartConfig;

/** The chart in one sentence, for screen readers and as its caption. */
function summary(growth: readonly SubscriberGrowthPoint[]): string {
	const first = growth[0];
	const last = growth.at(-1);
	if (!(first && last)) {
		return "No readers yet.";
	}
	let joined = 0;
	let left = 0;
	for (const point of growth) {
		joined += point.joined;
		left += point.left;
	}
	const before = first.active - first.joined + first.left;
	return `${plural(before, "reader")} on ${formatDay(first.day)}, ${formatCount(last.active)} on ${formatDay(last.day)}. ${plural(joined, "reader")} joined and ${formatCount(left)} left in these ${growth.length} days.`;
}

/** The tooltip of a day: readers at its end, who joined and who left. */
function DayTooltip({
	active,
	payload,
}: {
	active?: boolean;
	payload?: readonly { payload?: unknown }[];
}) {
	const point = payload?.[0]?.payload as SubscriberGrowthPoint | undefined;
	if (!(active && point)) {
		return null;
	}
	return (
		<div className="rounded-xl bg-background px-3 py-2 text-xs shadow-lg ring-1 ring-foreground/10">
			<p className="font-medium text-foreground">{formatDay(point.day)}</p>
			<p className="text-foreground/70 tabular-nums">
				{plural(point.active, "reader")}
			</p>
			<p className="text-foreground/60 tabular-nums">
				{formatCount(point.joined)} joined, {formatCount(point.left)} left
			</p>
		</div>
	);
}

/** Active readers at the end of each day of the last 90 days. */
export function GrowthChart({
	growth,
}: {
	growth: readonly SubscriberGrowthPoint[];
}) {
	const caption = summary(growth);
	return (
		<figure className="flex flex-col gap-3">
			<figcaption className="text-[14px] text-foreground/60">
				{caption}
			</figcaption>
			<ChartContainer
				aria-label={`Subscriber growth chart. ${caption}`}
				className="aspect-auto h-56 w-full sm:h-64"
				config={CONFIG}
				role="img"
			>
				<AreaChart
					data={growth as SubscriberGrowthPoint[]}
					margin={{ top: 8, right: 8, bottom: 0, left: 0 }}
				>
					<defs>
						<linearGradient id="newsletter-growth" x1="0" x2="0" y1="0" y2="1">
							<stop
								offset="0%"
								stopColor="var(--color-active)"
								stopOpacity={0.3}
							/>
							<stop
								offset="100%"
								stopColor="var(--color-active)"
								stopOpacity={0}
							/>
						</linearGradient>
					</defs>
					<CartesianGrid strokeDasharray="3 3" vertical={false} />
					<XAxis
						axisLine={false}
						dataKey="day"
						minTickGap={40}
						tickFormatter={(day: string) => formatDay(day, false)}
						tickLine={false}
						tickMargin={8}
					/>
					<YAxis
						allowDecimals={false}
						axisLine={false}
						tickFormatter={(value: number) => formatCount(value)}
						tickLine={false}
						width={48}
					/>
					<ChartTooltip
						content={DayTooltip}
						cursor={{ stroke: "var(--color-active)", strokeOpacity: 0.3 }}
					/>
					<Area
						dataKey="active"
						fill="url(#newsletter-growth)"
						isAnimationActive={false}
						stroke="var(--color-active)"
						strokeWidth={2}
						type="monotone"
					/>
				</AreaChart>
			</ChartContainer>
		</figure>
	);
}
