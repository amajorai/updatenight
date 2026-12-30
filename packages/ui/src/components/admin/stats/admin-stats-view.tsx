"use client";

import { useAdminKit } from "@updatenight/ui/components/admin/admin-kit";
import {
	ADMIN_PANEL_FILL,
	AdminPage,
	AdminPageHeader,
	AdminSection,
} from "@updatenight/ui/components/admin/admin-page";
import {
	type ChartConfig,
	ChartContainer,
	ChartTooltip,
} from "@updatenight/ui/components/chart";
import { CHART_COLORS } from "@updatenight/ui/lib/chart-colors";
import { cn } from "@updatenight/ui/lib/utils";
import { Bar, BarChart, CartesianGrid, XAxis, YAxis } from "recharts";

export type AdminStatsKind = "entry" | "post" | "news";

export interface AdminStatsTotals {
	uniqueViewers: number;
	views: number;
}

export interface AdminStatsDay {
	date: string;
	entry: number;
	news: number;
	post: number;
	uniqueViewers: number;
	views: number;
}

export interface AdminStatsTopItem {
	allTimeViews: number;
	id: string;
	path: string;
	title: string;
	uniqueViewers: number;
	views: number;
}

/** What GET /api/admin/stats answers. */
export interface AdminStatsData {
	daily: AdminStatsDay[];
	days: number;
	from: string;
	timeZone: string;
	to: string;
	top: Record<AdminStatsKind, AdminStatsTopItem[]>;
	totals: AdminStatsTotals & {
		byKind: Record<AdminStatsKind, AdminStatsTotals>;
	};
}

export const ADMIN_STATS_RANGES = [7, 30, 90] as const;

const KINDS: {
	dot: string;
	key: AdminStatsKind;
	label: string;
	top: string;
}[] = [
	{
		dot: "bg-sky-600 dark:bg-sky-500",
		key: "entry",
		label: "Entries",
		top: "Top entries",
	},
	{
		dot: "bg-emerald-700 dark:bg-emerald-500",
		key: "post",
		label: "Posts",
		top: "Top posts",
	},
	{
		dot: "bg-orange-600 dark:bg-amber-400",
		key: "news",
		label: "News",
		top: "Top news",
	},
];

// The same colours as the dots, in both themes.
const CHART_CONFIG = {
	entry: { label: "Entries", theme: CHART_COLORS.blue },
	post: { label: "Posts", theme: CHART_COLORS.green },
	news: { label: "News", theme: CHART_COLORS.yellow },
} satisfies ChartConfig;

const number = new Intl.NumberFormat("en-US");
const n = (value: number) => number.format(value);
const plural = (value: number, one: string, many: string) =>
	`${n(value)} ${value === 1 ? one : many}`;

// Dates of the series are days in Singapore ("2026-12-12"); they are shown
// as written, whatever the reader's own zone.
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

function RangeSwitch({ days }: { days: number }) {
	const { Link } = useAdminKit();
	const item =
		"rounded-full px-3.5 py-1.5 text-sm tabular-nums outline-none focus-visible:ring-2 focus-visible:ring-ring pointer-coarse:px-4 pointer-coarse:py-2.5";
	return (
		<nav
			aria-label="Range"
			className={cn("flex items-center rounded-full p-1", ADMIN_PANEL_FILL)}
		>
			{ADMIN_STATS_RANGES.map((range) =>
				range === days ? (
					<span
						aria-current="page"
						className={cn(
							item,
							"bg-background font-medium text-foreground shadow-sm"
						)}
						key={range}
					>
						{range} days
					</span>
				) : (
					<Link
						className={cn(item, "text-foreground/60 hover:text-foreground")}
						href={`/admin/stats?days=${range}`}
						key={range}
					>
						{range} days
					</Link>
				)
			)}
		</nav>
	);
}

/** One number of the summary: label, a muted line, then the figure. */
function Summary({
	dot,
	label,
	totals,
}: {
	dot?: string;
	label: string;
	totals: AdminStatsTotals;
}) {
	return (
		<div className="flex min-w-0 flex-col">
			<span className="flex items-center gap-2 font-medium text-[15px] text-foreground">
				{dot && <span className={cn("size-2 shrink-0 rounded-full", dot)} />}
				{label}
			</span>
			<span className="mt-1 text-foreground/60 text-sm tabular-nums sm:text-[15px]">
				{plural(totals.uniqueViewers, "unique viewer", "unique viewers")}
			</span>
			{/* At the bottom, so the figures of a row line up when a line wraps. */}
			<span className="mt-auto pt-4 text-[34px] text-foreground tabular-nums leading-none tracking-[-0.03em] sm:text-[40px]">
				{n(totals.views)}
			</span>
		</div>
	);
}

/** The tooltip of one day of the chart: views per kind and unique viewers. */
function DayTooltip({
	active,
	payload,
}: {
	active?: boolean;
	payload?: readonly { payload?: unknown }[];
}) {
	const day = payload?.[0]?.payload as AdminStatsDay | undefined;
	if (!(active && day)) {
		return null;
	}
	return (
		<div className="grid min-w-40 gap-1.5 rounded-lg border border-border/50 bg-background px-2.5 py-1.5 text-xs shadow-xl">
			<p className="font-medium text-foreground">
				{dayLong.format(asDay(day.date))}
			</p>
			{KINDS.map((kind) => (
				<p className="flex items-center gap-2" key={kind.key}>
					<span className={cn("size-2 shrink-0 rounded-full", kind.dot)} />
					<span className="flex-1 text-foreground/60">{kind.label}</span>
					<span className="font-medium text-foreground tabular-nums">
						{n(day[kind.key])}
					</span>
				</p>
			))}
			<p className="text-foreground/60 tabular-nums">
				{plural(day.uniqueViewers, "unique viewer", "unique viewers")}
			</p>
		</div>
	);
}

function DailyChart({ data }: { data: AdminStatsData }) {
	const peakUnique = data.daily.reduce(
		(best, day) => Math.max(best, day.uniqueViewers),
		0
	);
	return (
		<div
			className={cn(
				"flex flex-col gap-5 rounded-2xl p-5 sm:p-7",
				ADMIN_PANEL_FILL
			)}
		>
			<div className="flex flex-wrap gap-x-5 gap-y-1 text-sm">
				{/* The order says which part is which, without the colours. */}
				<span className="text-foreground/60">
					Each bar, from the bottom up:
				</span>
				{KINDS.map((kind) => (
					<span
						className="flex items-center gap-2 text-foreground/60"
						key={kind.key}
					>
						<span className={cn("size-2 rounded-full", kind.dot)} />
						{kind.label}
						<span className="text-foreground tabular-nums">
							{n(data.totals.byKind[kind.key].views)}
						</span>
					</span>
				))}
			</div>
			<ChartContainer
				aria-label={`Views per day, the last ${data.days} days`}
				className="aspect-auto h-[240px] w-full sm:h-[280px]"
				config={CHART_CONFIG}
				role="img"
			>
				<BarChart
					accessibilityLayer
					data={data.daily}
					margin={{ bottom: 0, left: 0, right: 4, top: 4 }}
				>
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
							<DayTooltip active={props.active} payload={props.payload} />
						)}
						cursor={{ fillOpacity: 0.5 }}
					/>
					{KINDS.map((kind) => (
						<Bar
							dataKey={kind.key}
							fill={`var(--color-${kind.key})`}
							isAnimationActive={false}
							key={kind.key}
							maxBarSize={40}
							stackId="views"
						/>
					))}
				</BarChart>
			</ChartContainer>
			<p className="text-foreground/60 text-sm tabular-nums">
				Most unique viewers in one day: {n(peakUnique)}
			</p>
		</div>
	);
}

function TopList({
	items,
	title,
}: {
	items: AdminStatsTopItem[];
	title: string;
}) {
	const { Link } = useAdminKit();
	return (
		<AdminSection title={title}>
			<div className={cn("rounded-2xl p-2 sm:p-3", ADMIN_PANEL_FILL)}>
				{items.length === 0 ? (
					<p className="px-3 py-3 text-[15px] text-foreground/60 sm:px-4">
						No views in this range.
					</p>
				) : (
					<ol className="flex flex-col">
						{items.map((item, index) => (
							<li
								className="flex items-start gap-3 rounded-xl px-3 py-3 sm:px-4"
								key={item.id}
							>
								<span className="w-5 shrink-0 pt-px text-[15px] text-foreground/60 tabular-nums">
									{index + 1}
								</span>
								<div className="min-w-0 flex-1">
									<Link
										className="line-clamp-2 break-words font-medium text-[15px] text-foreground underline-offset-4 outline-none hover:underline focus-visible:underline"
										href={item.path}
									>
										{item.title}
									</Link>
									<p className="mt-0.5 text-foreground/60 text-sm tabular-nums">
										<span className="whitespace-nowrap">
											{plural(
												item.uniqueViewers,
												"unique viewer",
												"unique viewers"
											)}
											,
										</span>{" "}
										<span className="whitespace-nowrap">
											{n(item.allTimeViews)} all time
										</span>
									</p>
								</div>
								<span className="shrink-0 pt-px text-right text-[15px] text-foreground tabular-nums">
									{n(item.views)}
									<span className="text-foreground/60">
										{item.views === 1 ? " view" : " views"}
									</span>
								</span>
							</li>
						))}
					</ol>
				)}
			</div>
		</AdminSection>
	);
}

/**
 * The admin Stats page: how often entry, post and story pages were opened
 * in the last 7, 30 or 90 days, per kind and per day, and what was opened
 * most.
 */
export function AdminStatsView({ data }: { data: AdminStatsData }) {
	return (
		<AdminPage width="narrow">
			<AdminPageHeader
				actions={<RangeSwitch days={data.days} />}
				subtitle="Page views of entries, posts and news. Days are in Singapore time."
				title="Stats"
			/>

			<AdminSection title={`Last ${data.days} days`}>
				<div
					className={cn(
						"grid grid-cols-2 gap-x-6 gap-y-10 rounded-2xl p-7 sm:p-9 lg:grid-cols-4",
						ADMIN_PANEL_FILL
					)}
				>
					<Summary label="All views" totals={data.totals} />
					{KINDS.map((kind) => (
						<Summary
							dot={kind.dot}
							key={kind.key}
							label={kind.label}
							totals={data.totals.byKind[kind.key]}
						/>
					))}
				</div>
			</AdminSection>

			<AdminSection title="Views per day">
				<DailyChart data={data} />
			</AdminSection>

			{KINDS.map((kind) => (
				<TopList items={data.top[kind.key]} key={kind.key} title={kind.top} />
			))}
		</AdminPage>
	);
}
