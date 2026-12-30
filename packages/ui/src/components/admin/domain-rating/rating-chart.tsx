"use client";

import type { DomainRatingPoint } from "@updatenight/types/domain-rating";
import {
	type ChartConfig,
	ChartContainer,
	ChartTooltip,
} from "@updatenight/ui/components/chart";
import { CartesianGrid, Line, LineChart, XAxis, YAxis } from "recharts";
import { formatDay } from "../newsletter/newsletter-format";
import {
	dayTicks,
	dayTime,
	formatScore,
	scoreAxis,
	timeDay,
} from "./rating-format";

/** The blue of our charts; darker in light, where it is too pale on a panel. */
const CONFIG = {
	score: { label: "Score", theme: { dark: "#0ea5e9", light: "#0284c7" } },
} satisfies ChartConfig;

/** Up to this many days each one gets a dot. */
const MOST_DOTS = 31;

function ScoreTooltip({
	active,
	payload,
}: {
	active?: boolean;
	payload?: readonly { payload?: unknown }[];
}) {
	const point = payload?.[0]?.payload as DomainRatingPoint | undefined;
	if (!(active && point)) {
		return null;
	}
	return (
		<div className="rounded-xl bg-background px-3 py-2 text-xs shadow-lg ring-1 ring-foreground/10">
			<p className="font-medium text-foreground">{formatDay(point.day)}</p>
			<p className="text-foreground/70 tabular-nums">
				{formatScore(point.score)}
			</p>
		</div>
	);
}

/** The stored scores, one point a day. */
export function RatingChart({
	history,
	scale,
}: {
	history: readonly DomainRatingPoint[];
	scale: number;
}) {
	const first = history[0];
	const last = history.at(-1);
	if (!(first && last)) {
		return null;
	}
	const caption = `${formatScore(first.score)} on ${formatDay(first.day)}, ${formatScore(last.score)} on ${formatDay(last.day)}.`;
	return (
		<figure className="flex flex-col gap-3">
			<figcaption className="text-[14px] text-foreground/60 tabular-nums">
				{caption}
			</figcaption>
			<ChartContainer
				aria-label={`Domain rating chart. ${caption}`}
				className="aspect-auto h-56 w-full sm:h-64"
				config={CONFIG}
				role="img"
			>
				<LineChart
					data={history.map((point) => ({
						...point,
						time: dayTime(point.day),
					}))}
					margin={{ bottom: 0, left: 0, right: 12, top: 8 }}
				>
					<CartesianGrid strokeDasharray="3 3" vertical={false} />
					<XAxis
						axisLine={false}
						dataKey="time"
						domain={["dataMin", "dataMax"]}
						minTickGap={24}
						tickFormatter={(time: number) => formatDay(timeDay(time), false)}
						tickLine={false}
						tickMargin={8}
						ticks={dayTicks(history)}
						type="number"
					/>
					<YAxis
						axisLine={false}
						domain={scoreAxis(history, scale)}
						tickFormatter={(value: number) => formatScore(value)}
						tickLine={false}
						width={40}
					/>
					<ChartTooltip
						content={ScoreTooltip}
						cursor={{ stroke: "var(--color-score)", strokeOpacity: 0.3 }}
					/>
					<Line
						dataKey="score"
						dot={history.length <= MOST_DOTS}
						isAnimationActive={false}
						stroke="var(--color-score)"
						strokeWidth={2}
						type="linear"
					/>
				</LineChart>
			</ChartContainer>
		</figure>
	);
}
