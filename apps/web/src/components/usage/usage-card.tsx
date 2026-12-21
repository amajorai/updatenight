import { cn } from "@updatenight/ui/lib/utils";
import { PANEL, SECTION_TITLE } from "@/src/components/gallery/gallery-classes";
import { StreakBadge } from "@/src/components/streaks/streak-fire";
import {
	barShares,
	formatDay,
	formatDays,
	formatTokens,
	formatUsd,
	projectLabel,
	type UsageSummary,
} from "@/src/lib/usage";

const CHART_HEIGHT = 96;
const BAR_STEP = 10;
const BAR_WIDTH = 7;
const STAT_LABEL = "text-[12.5px] text-foreground/50";
const STAT_VALUE =
	"font-display text-[28px] text-foreground leading-none tracking-[-0.01em] sm:text-[32px]";

function Stat({ label, value }: { label: string; value: string }) {
	return (
		<div className="min-w-0">
			<p className={STAT_VALUE}>{value}</p>
			<p className={cn(STAT_LABEL, "mt-1.5")}>{label}</p>
		</div>
	);
}

/** The current streak, with titan.tf's streak fire round its badge. */
function StreakStat({ days }: { days: number }) {
	return (
		<div className="min-w-0">
			<div className="flex items-center gap-2.5">
				<StreakBadge days={days} />
				<p className={STAT_VALUE}>{formatDays(days)}</p>
			</div>
			<p className={cn(STAT_LABEL, "mt-1.5")}>streak</p>
		</div>
	);
}

/** Tokens a day as columns, oldest on the left; each column names its day. */
function DailyChart({ daily }: { daily: UsageSummary["daily"] }) {
	const shares = barShares(daily.map((day) => day.tokens));
	const width = daily.length * BAR_STEP - (BAR_STEP - BAR_WIDTH);
	const first = daily.at(0);
	const last = daily.at(-1);
	return (
		<figure>
			<svg
				aria-label={`Tokens a day over the last ${daily.length} days`}
				className="h-24 w-full text-foreground"
				preserveAspectRatio="none"
				role="img"
				viewBox={`0 0 ${width} ${CHART_HEIGHT}`}
			>
				{daily.map((day, index) => {
					const height = Math.max(1, shares[index] * CHART_HEIGHT);
					return (
						<rect
							fill="currentColor"
							height={height}
							key={day.day}
							opacity={day.tokens > 0 ? 0.85 : 0.12}
							rx={1.5}
							width={BAR_WIDTH}
							x={index * BAR_STEP}
							y={CHART_HEIGHT - height}
						>
							<title>
								{`${formatDay(day.day)}: ${formatTokens(day.tokens)} tokens, ${formatUsd(day.costUsd)}`}
							</title>
						</rect>
					);
				})}
			</svg>
			{first && last && (
				<figcaption className="mt-2 flex justify-between text-[12px] text-foreground/45">
					<span>{formatDay(first.day)}</span>
					<span>{formatDay(last.day)}</span>
				</figcaption>
			)}
		</figure>
	);
}

interface BarItem {
	key: string;
	label: string;
	note: string;
	value: number;
}

/** A ranked list where each line carries a bar of its share of the first. */
function BarList({ items, title }: { items: BarItem[]; title: string }) {
	if (items.length === 0) {
		return null;
	}
	const shares = barShares(items.map((item) => item.value));
	return (
		<div className="min-w-0">
			<h3 className="text-[13px] text-foreground/50">{title}</h3>
			<ul className="mt-2.5 space-y-2.5">
				{items.map((item, index) => (
					<li className="min-w-0" key={item.key}>
						<div className="flex items-baseline justify-between gap-3 text-[13.5px]">
							<span className="min-w-0 truncate text-foreground">
								{item.label}
							</span>
							<span className="shrink-0 text-foreground/55 tabular-nums">
								{item.note}
							</span>
						</div>
						<div className="mt-1 h-1.5 overflow-hidden rounded-full bg-background">
							<div
								className="h-full rounded-full bg-foreground/80"
								style={{ width: `${(shares[index] * 100).toFixed(1)}%` }}
							/>
						</div>
					</li>
				))}
			</ul>
		</div>
	);
}

/**
 * A person's token usage on their public profile: totals, tokens a day over
 * the last 90 days, spend by project, and tokens by tool and model. The page
 * only renders it when the person shares usage and has synced a day.
 */
export function UsageCard({ summary }: { summary: UsageSummary }) {
	const { streak, totals } = summary;
	const projects = summary.projects
		.filter((project) => project.costUsd > 0)
		.map((project) => ({
			key: `project:${project.project}`,
			label: projectLabel(project.project),
			note: formatUsd(project.costUsd),
			value: project.costUsd,
		}));
	const tools = summary.byTool.map((tool) => ({
		key: tool.tool,
		label: tool.name,
		note: formatTokens(tool.tokens),
		value: tool.tokens,
	}));
	const models = summary.byModel.slice(0, 5).map((model) => ({
		key: model.model,
		label: model.model,
		note: formatTokens(model.tokens),
		value: model.tokens,
	}));

	return (
		<section aria-labelledby="usage-card-title" className={PANEL}>
			<div className="flex flex-wrap items-baseline justify-between gap-2">
				<h2 className={SECTION_TITLE} id="usage-card-title">
					Token usage
				</h2>
				<p className="text-[12.5px] text-foreground/45">
					Claude Code, Codex and Gemini CLI
				</p>
			</div>
			<div className="mt-5 grid grid-cols-2 gap-x-6 gap-y-5 sm:grid-cols-4">
				<Stat label="tokens" value={formatTokens(totals.tokens)} />
				<Stat label="spent" value={formatUsd(totals.costUsd)} />
				<StreakStat days={streak.current} />
				<Stat label="longest streak" value={formatDays(streak.longest)} />
			</div>
			<div className="mt-7">
				<DailyChart daily={summary.daily} />
			</div>
			<div className="mt-7 grid gap-x-8 gap-y-6 sm:grid-cols-2">
				<BarList items={projects} title="Spend by project" />
				<div className="space-y-6">
					<BarList items={tools} title="Tokens by tool" />
					<BarList items={models} title="Tokens by model" />
				</div>
			</div>
		</section>
	);
}
