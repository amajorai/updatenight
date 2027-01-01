import {
	type AccountInsights,
	INSIGHT_MIN_VIEWERS,
	INSIGHT_SOURCES,
	type InsightCountries,
} from "@updatenight/types/account-insights";
import { zoneLongLabel } from "@updatenight/ui/lib/time-zone";
import { cn } from "@updatenight/ui/lib/utils";
import { ExternalLink } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";
import { PrivateNote } from "@/src/components/community/insights/metric-list";
import { Figure, Section } from "@/src/components/follows/follow-stats-view";
import { PANEL, QUIET_LINK } from "@/src/components/gallery/gallery-classes";
import { PageHeader } from "@/src/components/page-header";
import { countryName } from "@/src/lib/deals-countries";
import { followersPath } from "@/src/lib/follows";
import {
	count,
	counted,
	dayText,
	insightSummary,
	SOURCE_LABEL,
} from "@/src/lib/insight-text";
import { FollowerGrowth, InsightCards } from "./insights-cards";
import { InsightsExport } from "./insights-export";
import { InsightsRange } from "./insights-range";
import { ShareList } from "./share-list";

const NOTE = "mt-3 text-[13.5px] text-foreground/60 leading-relaxed";
const SUBTITLE = "font-medium text-[14px] text-foreground";
const EDIT_PROFILE_PATH = "/people/me?sheet=edit";

const hourText = (hour: number) => `${String(hour).padStart(2, "0")}:00`;

/** Views per hour of the day, with the busiest hour in words. */
function ActiveTimes({
	hours,
	timeZone,
}: {
	hours: number[];
	timeZone: string;
}) {
	const most = Math.max(...hours, 1);
	const busiest = hours.indexOf(most);
	return (
		<div>
			<h3 className={SUBTITLE}>Most active times</h3>
			<p className="mt-1 text-[13px] text-foreground/60">
				{busiest >= 0 &&
					`Most views come between ${hourText(busiest)} and ${hourText((busiest + 1) % 24)}, `}
				{zoneLongLabel(Date.now(), timeZone)}.
			</p>
			<div
				aria-label="Views per hour of the day"
				className="mt-4 flex h-28 items-end gap-0.5 sm:gap-1"
				role="img"
			>
				{hours.map((value, hour) => (
					<div
						className={cn(
							"min-h-0.5 flex-1 rounded-t-sm",
							value === most ? "bg-foreground" : "bg-foreground/25"
						)}
						key={hourText(hour)}
						style={{ height: `${(value / most) * 100}%` }}
						title={`${hourText(hour)}: ${counted(value, "view", "views")}`}
					/>
				))}
			</div>
			<div
				aria-hidden="true"
				className="mt-1.5 flex justify-between text-[12px] text-foreground/60 tabular-nums"
			>
				{[0, 6, 12, 18, 23].map((hour) => (
					<span key={hour}>{hourText(hour)}</span>
				))}
			</div>
		</div>
	);
}

/** The largest countries, and everybody else in one row. */
function Countries({
	countries,
	title,
}: {
	countries: InsightCountries;
	title: string;
}) {
	const { others, top } = countries;
	const rows = top.map(({ code, count: value }) => ({
		label: countryName(code),
		value,
	}));
	if (others > 0) {
		rows.push({ label: "Other countries", value: others });
	}
	return (
		<div>
			<h3 className={cn(SUBTITLE, "mb-4")}>{title}</h3>
			<ShareList
				rows={rows}
				whole={rows.reduce((sum, row) => sum + row.value, 0)}
			/>
		</div>
	);
}

function Viewers({
	insights,
	own,
}: {
	insights: AccountInsights;
	own: boolean;
}) {
	const { audience, countedSince, days, hours, sources, totals, viewersFrom } =
		insights;
	const countries = insights.countries?.viewers;
	const [first] = days;
	const cut = Boolean(first && first.date < viewersFrom);
	const known = sources
		? INSIGHT_SOURCES.filter((source) => sources[source] > 0).toSorted(
				(a, b) => sources[b] - sources[a]
			)
		: [];
	const visits = known.reduce(
		(sum, source) => sum + (sources?.[source] ?? 0),
		0
	);
	return (
		<Section title="Viewers">
			<div className={cn(PANEL, "space-y-8")}>
				<Figure
					label="Viewers"
					note={cut ? `Since ${dayText(viewersFrom)}` : undefined}
					value={count(totals.viewers)}
				/>
				{audience ? (
					<ShareList
						rows={[
							{ label: "Followers", value: audience.followers },
							{ label: "Not followers", value: audience.others },
						]}
						whole={totals.viewers}
					/>
				) : (
					<p className="text-[14px] text-foreground/60">
						Who viewed, when, and from where shows from {INSIGHT_MIN_VIEWERS}{" "}
						viewers on, so it never points at one person.
					</p>
				)}
				{countries && <Countries countries={countries} title="Top countries" />}
				{hours && <ActiveTimes hours={hours} timeZone={insights.timeZone} />}
				{known.length > 0 && (
					<div>
						<h3 className={cn(SUBTITLE, "mb-4")}>Where views came from</h3>
						<ShareList
							rows={known.map((source) => ({
								label: SOURCE_LABEL[source],
								value: sources?.[source] ?? 0,
							}))}
							whole={visits}
						/>
					</div>
				)}
			</div>
			<p className={NOTE}>
				{cut && "Views are kept for 90 days, so older viewers are not known. "}
				Visitors who are signed out count as not followers.
				{countries && " A country with one viewer is not named."}
				{sources &&
					` Where views came from counts since ${dayText(countedSince)}.`}
				{own
					? " Your own opens do not count."
					: " The member's own opens do not count."}
			</p>
		</Section>
	);
}

function ProfileLinks({
	insights,
	own,
}: {
	insights: AccountInsights;
	own: boolean;
}) {
	const { countedSince, totals, websiteUrl } = insights;
	let body: ReactNode;
	if (websiteUrl) {
		body = (
			<p className="flex items-center justify-between gap-4 text-[15px]">
				<a
					className="inline-flex min-w-0 items-center gap-2 rounded-md outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring"
					href={websiteUrl}
					rel="noopener noreferrer"
					target="_blank"
				>
					<ExternalLink aria-hidden="true" className="size-4 shrink-0" />
					<span className="truncate">{websiteUrl}</span>
				</a>
				<span className="shrink-0 tabular-nums">
					{counted(totals.linkClicks, "click", "clicks")}
				</span>
			</p>
		);
	} else if (own) {
		body = (
			<p className="text-[14px] text-foreground/60">
				Your profile has no website.{" "}
				<Link
					className="font-medium text-foreground underline underline-offset-4"
					href={EDIT_PROFILE_PATH}
				>
					Add one
				</Link>{" "}
				to see how often people open it.
			</p>
		);
	} else {
		body = (
			<p className="text-[14px] text-foreground/60">
				This profile has no website.
			</p>
		);
	}
	return (
		<Section title="Profile link clicks">
			<div className={PANEL}>{body}</div>
			<p className={NOTE}>
				Once per person and day, since {dayText(countedSince)}.
			</p>
		</Section>
	);
}

function Followers({ insights }: { insights: AccountInsights }) {
	const { days, followsSince, handle, totals } = insights;
	const shown = days.filter((day) => followsSince && day.date >= followsSince);
	const countries = insights.countries?.followers;
	return (
		<Section title="Followers">
			<div className={cn(PANEL, "space-y-8")}>
				<div className="grid grid-cols-3 gap-x-4">
					<Figure label="Total" value={count(totals.followers)} />
					<Figure label="Follows" value={count(totals.follows)} />
					<Figure label="Unfollows" value={count(totals.unfollows)} />
				</div>
				{shown.length > 0 && <FollowerGrowth days={shown} />}
				{countries && (
					<Countries
						countries={countries}
						title="Countries of followers who viewed"
					/>
				)}
			</div>
			<p className={NOTE}>
				{followsSince &&
					`Follows and unfollows count since ${dayText(followsSince)}. `}
				<Link
					className="font-medium text-foreground underline underline-offset-4"
					href={followersPath("person", handle)}
				>
					See the followers
				</Link>
			</p>
		</Section>
	);
}

/**
 * The overview of an account: a summary, four numbers with a chart, link
 * clicks, viewers and followers. `own` is false on the staff page, which
 * has no export.
 */
export function InsightsOverview({
	basePath,
	breadcrumbs,
	insights,
	own = true,
}: {
	/** This page, without the range. */
	basePath: string;
	breadcrumbs?: ReactNode;
	insights: AccountInsights;
	own?: boolean;
}) {
	const { countedSince, days, range, totals } = insights;
	const [first] = days;
	const started = Boolean(first && first.date < countedSince);
	return (
		<>
			<PageHeader
				actions={own ? <InsightsExport insights={insights} /> : undefined}
				breadcrumbs={breadcrumbs}
				className="mb-6"
				subtitle={
					own
						? "How your posts and your profile do."
						: `How the posts and the profile of ${insights.name} do.`
				}
				title={own ? "Insights" : insights.name}
			/>
			<InsightsRange basePath={basePath} range={range} />
			<p className="mt-6 mb-5 max-w-2xl text-[17px] text-foreground leading-relaxed">
				{insightSummary(insights, own)}
			</p>
			<InsightCards insights={insights} />
			<p className={NOTE}>
				{counted(totals.likes, "like", "likes")},{" "}
				{counted(totals.replies, "comment", "comments")} and{" "}
				{counted(totals.shares, "share", "shares")} by signed-in members.
				{started &&
					` Likes and profile views count since ${dayText(countedSince)}.`}{" "}
				Days are in Singapore time.
			</p>
			<div className="mt-3">
				<PrivateNote>
					{own
						? "Only you can see these numbers."
						: "Private numbers of this member. Do not share them."}
				</PrivateNote>
			</div>
			<ProfileLinks insights={insights} own={own} />
			<Viewers insights={insights} own={own} />
			<Followers insights={insights} />
			{own && (
				<p className="mt-8">
					<Link className={QUIET_LINK} href="/privacy">
						How we count and what we keep
					</Link>
				</p>
			)}
		</>
	);
}
