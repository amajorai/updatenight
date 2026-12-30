"use client";

import {
	type ChartConfig,
	ChartContainer,
	ChartTooltip,
} from "@updatenight/ui/components/chart";
import { CHART_COLORS } from "@updatenight/ui/lib/chart-colors";
import {
	Bar,
	BarChart,
	CartesianGrid,
	Line,
	LineChart,
	XAxis,
	YAxis,
} from "recharts";

/** One day of the charts, a day in Singapore time ("2026-12-13"). */
export interface FollowChartDay {
	date: string;
	followers: number;
	gained: number;
	lost: number;
	uniqueViewers: number;
	views: number;
}

const CHART_CONFIG = {
	followers: { label: "Followers", theme: CHART_COLORS.green },
	views: { label: "Views", theme: CHART_COLORS.blue },
} satisfies ChartConfig;

const number = new Intl.NumberFormat("en-US");
const n = (value: number) => number.format(value);
const plural = (value: number, one: string, many: string) =>
	`${n(value)} ${value === 1 ? one : many}`;

// The days are shown as written, whatever the reader's own zone.
const dayLabel = new Intl.DateTimeFormat("en-GB", {
	day: "numeric",
	month: "short",
	timeZone: "UTC",
});
const dayLong = new Intl.DateTimeFormat("en-GB", {
	day: "numeric",
	month: "short",
	timeZone: "UTC",
	weekday: "short",
});
const asDay = (date: string) => new Date(`${date}T00:00:00Z`);

function DayTooltip({
	active,
	payload,
	show,
}: {
	active?: boolean;
	payload?: readonly { payload?: unknown }[];
	show: "followers" | "views";
}) {
	const day = payload?.[0]?.payload as FollowChartDay | undefined;
	if (!(active && day)) {
		return null;
	}
	return (
		<div className="grid min-w-40 gap-1 rounded-lg border border-border/50 bg-background px-2.5 py-1.5 text-xs shadow-xl">
			<p className="font-medium text-foreground">
				{dayLong.format(asDay(day.date))}
			</p>
			{show === "followers" ? (
				<>
					<p className="text-foreground tabular-nums">
						{plural(day.followers, "follower", "followers")}
					</p>
					<p className="text-foreground/60 tabular-nums">
						+{n(day.gained)} new, -{n(day.lost)} left
					</p>
				</>
			) : (
				<>
					<p className="text-foreground tabular-nums">
						{plural(day.views, "view", "views")}
					</p>
					<p className="text-foreground/60 tabular-nums">
						{plural(day.uniqueViewers, "unique viewer", "unique viewers")}
					</p>
				</>
			)}
		</div>
	);
}

const CHART_CLASS = "aspect-auto h-[200px] w-full sm:h-[240px]";
const MARGIN = { bottom: 0, left: 0, right: 4, top: 4 };

/** Followers at the end of each day, as a line. */
export function FollowersChart({ daily }: { daily: FollowChartDay[] }) {
	return (
		<ChartContainer
			aria-label="Followers per day"
			className={CHART_CLASS}
			config={CHART_CONFIG}
			role="img"
		>
			<LineChart accessibilityLayer data={daily} margin={MARGIN}>
				<CartesianGrid vertical={false} />
				<XAxis
					axisLine={false}
					dataKey="date"
					minTickGap={20}
					tickFormatter={(date: string) => dayLabel.format(asDay(date))}
					tickLine={false}
					tickMargin={8}
				/>
				<YAxis
					allowDecimals={false}
					axisLine={false}
					tickFormatter={(value: number) => n(value)}
					tickLine={false}
					width={40}
				/>

				<ChartTooltip
					content={(props) => (
						<DayTooltip
							active={props.active}
							payload={props.payload}
							show="followers"
						/>
					)}
				/>
				<Line
					dataKey="followers"
					dot={daily.length === 1}
					isAnimationActive={false}
					stroke="var(--color-followers)"
					strokeWidth={2}
					type="monotone"
				/>
			</LineChart>
		</ChartContainer>
	);
}

/** Page views of each day, as bars. */
export function ViewsChart({ daily }: { daily: FollowChartDay[] }) {
	return (
		<ChartContainer
			aria-label="Views per day"
			className={CHART_CLASS}
			config={CHART_CONFIG}
			role="img"
		>
			<BarChart accessibilityLayer data={daily} margin={MARGIN}>
				<CartesianGrid vertical={false} />
				<XAxis
					axisLine={false}
					dataKey="date"
					minTickGap={20}
					tickFormatter={(date: string) => dayLabel.format(asDay(date))}
					tickLine={false}
					tickMargin={8}
				/>
				<YAxis
					allowDecimals={false}
					axisLine={false}
					tickFormatter={(value: number) => n(value)}
					tickLine={false}
					width={40}
				/>

				<ChartTooltip
					content={(props) => (
						<DayTooltip
							active={props.active}
							payload={props.payload}
							show="views"
						/>
					)}
					cursor={{ fillOpacity: 0.5 }}
				/>
				<Bar
					dataKey="views"
					fill="var(--color-views)"
					isAnimationActive={false}
					maxBarSize={40}
				/>
			</BarChart>
		</ChartContainer>
	);
}
