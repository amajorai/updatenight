"use client";

import {
	type ChartConfig,
	ChartContainer,
	ChartTooltip,
} from "@updatenight/ui/components/chart";
import {
	CHART_COLORS,
	type ChartColor,
} from "@updatenight/ui/lib/chart-colors";
import {
	Bar,
	BarChart,
	CartesianGrid,
	Line,
	LineChart,
	XAxis,
	YAxis,
} from "recharts";

/** One day of a chart, a day in Singapore time ("2026-12-13"). */
export interface InsightChartDay {
	date: string;
	value: number;
}

const number = new Intl.NumberFormat("en-US");
const n = (value: number) => number.format(value);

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
	year: "numeric",
});
const asDay = (date: string) => new Date(`${date}T00:00:00Z`);

const CHART_CLASS = "aspect-auto h-[200px] w-full sm:h-[240px]";
const MARGIN = { bottom: 0, left: 0, right: 4, top: 4 };

function DayTooltip({
	active,
	label,
	payload,
}: {
	active?: boolean;
	label: string;
	payload?: readonly { payload?: unknown }[];
}) {
	const day = payload?.[0]?.payload as InsightChartDay | undefined;
	if (!(active && day)) {
		return null;
	}
	return (
		<div className="grid min-w-36 gap-1 rounded-lg border border-border/50 bg-background px-2.5 py-1.5 text-xs shadow-xl">
			<p className="font-medium text-foreground">
				{dayLong.format(asDay(day.date))}
			</p>
			<p className="text-foreground/70 tabular-nums">
				{label}: {n(day.value)}
			</p>
		</div>
	);
}

/**
 * One count per day: bars for what happened on a day, a line for a total at
 * the end of it.
 */
export function InsightChart({
	color = CHART_COLORS.blue,
	daily,
	label,
	line = false,
}: {
	color?: ChartColor;
	daily: InsightChartDay[];
	/** What is counted, as "Views". */
	label: string;
	line?: boolean;
}) {
	const config = { value: { label, theme: color } } satisfies ChartConfig;
	const axes = [
		<CartesianGrid key="grid" vertical={false} />,
		<XAxis
			axisLine={false}
			dataKey="date"
			key="x"
			minTickGap={20}
			tickFormatter={(date: string) => dayLabel.format(asDay(date))}
			tickLine={false}
			tickMargin={8}
		/>,
		<YAxis
			allowDecimals={false}
			axisLine={false}
			key="y"
			tickFormatter={(value: number) => n(value)}
			tickLine={false}
			width={40}
		/>,
		<ChartTooltip
			content={(props) => (
				<DayTooltip
					active={props.active}
					label={label}
					payload={props.payload}
				/>
			)}
			key="tooltip"
		/>,
	];
	return (
		<ChartContainer
			aria-label={`${label} per day`}
			className={CHART_CLASS}
			config={config}
			role="img"
		>
			{line ? (
				<LineChart accessibilityLayer data={daily} margin={MARGIN}>
					{axes}
					<Line
						dataKey="value"
						dot={daily.length === 1}
						isAnimationActive={false}
						stroke="var(--color-value)"
						strokeWidth={2}
						type="monotone"
					/>
				</LineChart>
			) : (
				<BarChart accessibilityLayer data={daily} margin={MARGIN}>
					{axes}
					<Bar
						dataKey="value"
						fill="var(--color-value)"
						isAnimationActive={false}
						maxBarSize={28}
						radius={[4, 4, 0, 0]}
					/>
				</BarChart>
			)}
		</ChartContainer>
	);
}
