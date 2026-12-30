"use client";

import type {
	AccountInsights,
	InsightDay,
} from "@updatenight/types/account-insights";
import { InsightChart } from "@updatenight/ui/components/insights/insight-chart";
import {
	CHART_COLORS,
	type ChartColor,
} from "@updatenight/ui/lib/chart-colors";
import { cn } from "@updatenight/ui/lib/utils";
import { useState } from "react";
import { PANEL, pillClass } from "@/src/components/gallery/gallery-classes";
import { changeText, count, signed } from "@/src/lib/insight-text";

type CardKey = "followers" | "interactions" | "viewers" | "views";

interface Card {
	color: ChartColor;
	hint: string;
	label: string;
	of: (day: InsightDay) => number;
	value: (insights: AccountInsights) => string;
}

const CARDS: Record<CardKey, Card> = {
	views: {
		color: CHART_COLORS.blue,
		hint: "Opens of the posts and the profile, once per person, page and day",
		label: "Views",
		of: (day) => day.postViews + day.profileViews,
		value: ({ totals }) => count(totals.views),
	},
	viewers: {
		color: CHART_COLORS.violet,
		hint: "Different people who opened a post or the profile",
		label: "Viewers",
		of: (day) => day.viewers,
		value: ({ totals }) => count(totals.viewers),
	},
	followers: {
		color: CHART_COLORS.green,
		hint: "New followers minus the people who stopped following",
		label: "Net followers",
		of: (day) => day.follows - day.unfollows,
		value: ({ totals }) => signed(totals.netFollowers),
	},
	interactions: {
		color: CHART_COLORS.amber,
		hint: "Likes, comments and shares together",
		label: "Interactions",
		of: (day) => day.likes + day.replies + day.shares,
		value: ({ totals }) => count(totals.interactions),
	},
};
const CARD_KEYS = Object.keys(CARDS) as CardKey[];

function cardChange(insights: AccountInsights, key: CardKey): string | null {
	const { changes, range } = insights;
	if (key === "followers") {
		// A percent of a net number says little: the number before does.
		const change = changes.followers;
		return change
			? `${signed(change.before)} in the ${range} days before`
			: null;
	}
	const text = changeText(changes[key], range);
	return text && key === "views" && changes.views?.postsOnly
		? `Posts: ${text}`
		: text;
}

/** The four numbers and, below them, the picked one per day. */
export function InsightCards({ insights }: { insights: AccountInsights }) {
	const [picked, setPicked] = useState<CardKey>("views");
	const card = CARDS[picked];
	return (
		<div className={PANEL}>
			<div className="grid grid-cols-2 gap-2 xl:grid-cols-4">
				{CARD_KEYS.map((key) => {
					const { hint, label, value } = CARDS[key];
					const on = key === picked;
					const change = cardChange(insights, key);
					return (
						<button
							aria-pressed={on}
							className={cn(
								"flex min-w-0 flex-col rounded-xl p-3 text-left outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring sm:p-4",
								on ? "bg-background" : "hover:bg-background/60"
							)}
							key={key}
							onClick={() => setPicked(key)}
							title={hint}
							type="button"
						>
							<span className="font-medium text-[14px] text-foreground">
								{label}
							</span>
							<span className="mt-3 text-[30px] text-foreground tabular-nums leading-none tracking-[-0.03em]">
								{value(insights)}
							</span>
							{change && (
								<span className="mt-2 text-[12.5px] text-foreground/60 tabular-nums">
									{change}
								</span>
							)}
						</button>
					);
				})}
			</div>
			<div className="mt-6">
				<InsightChart
					color={card.color}
					daily={insights.days.map((day) => ({
						date: day.date,
						value: card.of(day),
					}))}
					label={card.label}
				/>
			</div>
		</div>
	);
}

type FollowKey = "follows" | "overall" | "unfollows";

const FOLLOW_LABEL: Record<FollowKey, string> = {
	overall: "Overall",
	follows: "Follows",
	unfollows: "Unfollows",
};
const FOLLOW_KEYS = Object.keys(FOLLOW_LABEL) as FollowKey[];
const FOLLOW_COLOR: Record<FollowKey, ChartColor> = {
	follows: CHART_COLORS.green,
	overall: CHART_COLORS.green,
	unfollows: CHART_COLORS.rose,
};

/** Followers at the end of each day, or the follows or unfollows of a day. */
export function FollowerGrowth({ days }: { days: InsightDay[] }) {
	const [show, setShow] = useState<FollowKey>("overall");
	return (
		<div>
			<fieldset className="mb-4 flex flex-wrap gap-1.5">
				<legend className="sr-only">What the chart shows</legend>
				{FOLLOW_KEYS.map((key) => (
					<button
						aria-pressed={key === show}
						className={pillClass(
							key === show,
							cn(key !== show && "bg-background", "pointer-coarse:min-h-11")
						)}
						key={key}
						onClick={() => setShow(key)}
						type="button"
					>
						{FOLLOW_LABEL[key]}
					</button>
				))}
			</fieldset>
			<InsightChart
				color={FOLLOW_COLOR[show]}
				daily={days.map((day) => ({
					date: day.date,
					value: show === "overall" ? day.followers : day[show],
				}))}
				label={show === "overall" ? "Followers" : FOLLOW_LABEL[show]}
				line={show === "overall"}
			/>
		</div>
	);
}
