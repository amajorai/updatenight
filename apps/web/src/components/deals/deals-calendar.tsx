import { LocalTime } from "@updatenight/ui/components/time-zone";
import { cn } from "@updatenight/ui/lib/utils";
import { ArrowRight, CalendarClock } from "lucide-react";
import Link from "next/link";
import {
	type CalendarSeason,
	isOneDaySale,
	lastMoment,
	placesText,
	submissionState,
	submitHref,
} from "@/src/lib/deal-proposal";
import { type CampaignView, campaignPath } from "@/src/lib/deals";

const TEXT_LINK =
	"rounded-sm font-medium text-foreground underline underline-offset-2 outline-none focus-visible:ring-2 focus-visible:ring-ring";

/** When a sale takes deals, with the link to the form once it does. */
export function SubmissionsLine({
	now,
	season,
}: {
	now: number;
	season: CalendarSeason;
}) {
	const state = submissionState(season, now);
	if (state === "open") {
		return (
			<Link className={TEXT_LINK} href={submitHref(season.slug)}>
				Propose a deal
				<span className="sr-only"> for {season.name}</span>
			</Link>
		);
	}
	if (state === "soon") {
		return <>Submissions open soon</>;
	}
	return (
		<>
			Submissions open{" "}
			<LocalTime format="date" value={season.submissionsOpenAt} />
		</>
	);
}

function SeasonDates({ season }: { season: CalendarSeason }) {
	if (isOneDaySale(season)) {
		return <LocalTime format="date" value={season.startsAt} />;
	}
	return (
		<>
			<LocalTime format="date" value={season.startsAt} /> to{" "}
			<LocalTime format="date" value={lastMoment(season.endsAt)} />
		</>
	);
}

/** The coming sales, each with its dates and when it takes deals. */
export function DealsCalendar({
	className,
	now,
	seasons,
}: {
	className?: string;
	now: number;
	seasons: readonly CalendarSeason[];
}) {
	if (seasons.length === 0) {
		return null;
	}
	return (
		<section aria-labelledby="deals-calendar-title" className={className}>
			<h2
				className="font-semibold text-[20px] text-foreground tracking-tight"
				id="deals-calendar-title"
			>
				Coming sales
			</h2>
			<ul className="mt-4 divide-y rounded-2xl border">
				{seasons.map((season) => (
					<li
						className="flex flex-col gap-3 p-4 sm:flex-row sm:items-start sm:justify-between sm:gap-6 sm:p-5"
						key={season.slug}
					>
						<div className="min-w-0">
							<h3 className="font-medium text-[16px] text-foreground">
								{season.page ? (
									<Link
										className="rounded-sm underline-offset-2 outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring"
										href={campaignPath(season.slug)}
									>
										{season.name}
									</Link>
								) : (
									season.name
								)}
							</h3>
							<p className="mt-1 text-[14px] text-foreground/70">
								<SeasonDates season={season} />
								{" · "}
								{placesText(season.countries)}
							</p>
							{season.description && (
								<p className="mt-1 max-w-xl text-[14px] text-foreground/60">
									{season.description}
								</p>
							)}
						</div>
						<p className="shrink-0 text-[14px] text-foreground/70">
							<SubmissionsLine now={now} season={season} />
						</p>
					</li>
				))}
			</ul>
		</section>
	);
}

/** Above the deals of a campaign that has not started yet. */
export function UpcomingNote({
	campaign,
	now,
	season,
}: {
	campaign: CampaignView;
	now: number;
	season?: CalendarSeason;
}) {
	return (
		<p className="rounded-2xl bg-foreground/[0.04] px-4 py-3 text-[14px] text-foreground/70">
			<CalendarClock
				aria-hidden="true"
				className="mr-2 inline size-4 align-[-3px]"
			/>
			{campaign.name} opens on{" "}
			<LocalTime format="date" value={campaign.startsAt} />.
			{season && (
				<>
					{" "}
					Run a product or a shop? <SubmissionsLine now={now} season={season} />
					.
				</>
			)}
		</p>
	);
}

/**
 * The button to list a deal for a campaign, or the date it opens. Without a
 * calendar the button stays: the form page says itself what is open.
 */
export function ListDealAction({
	campaign,
	className,
	label,
	now,
	season,
}: {
	campaign: CampaignView;
	className?: string;
	label: string;
	now: number;
	season?: CalendarSeason;
}) {
	if (season && !season.takesProposals) {
		return (
			<p className={cn("text-[14px] text-foreground/70", className)}>
				<SubmissionsLine now={now} season={season} />
			</p>
		);
	}
	return (
		<Link
			className={cn(
				"inline-flex h-11 w-fit shrink-0 items-center gap-2 rounded-full bg-foreground px-5 font-medium text-[14.5px] text-background outline-none transition-colors hover:bg-foreground/85 focus-visible:ring-2 focus-visible:ring-ring",
				className
			)}
			href={submitHref(campaign.slug)}
		>
			{label}
			<ArrowRight aria-hidden="true" className="size-4" />
		</Link>
	);
}
