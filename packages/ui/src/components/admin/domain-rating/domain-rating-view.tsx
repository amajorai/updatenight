import type {
	DomainRatingOutcome,
	DomainRatingOverview,
} from "@updatenight/types/domain-rating";
import {
	AdminNotice,
	AdminPage,
	AdminPageHeader,
	AdminPanel,
	AdminSection,
} from "@updatenight/ui/components/admin/admin-page";
import { formatDay } from "../newsletter/newsletter-format";
import { RatingChart } from "./rating-chart";
import { formatScore } from "./rating-format";

/** What went wrong on a day without a score, and what to do about it. */
const NO_SCORE_REASONS: Record<
	Exclude<DomainRatingOutcome, "stored">,
	string
> = {
	address_refused:
		"The source refused the server's IP address. Set the server's IPv4 address on the Open Page Rank account page.",
	failed: "The source gave no usable answer.",
	key_refused:
		"The source refused the key. Check OPEN_PAGE_RANK_API_KEY on the server.",
	no_score: "The source has no score for this domain yet.",
	rate_limited: "The source's request limit was reached.",
};

function Figure({
	label,
	note,
	scale,
	score,
}: {
	label: string;
	note: string;
	scale: number;
	score: number;
}) {
	return (
		<div className="flex min-w-0 flex-col">
			<span className="font-medium text-[15px] text-foreground">{label}</span>
			<span className="mt-1 text-balance text-foreground/60 text-sm tabular-nums sm:text-[15px]">
				{note}
			</span>
			<span className="mt-auto pt-4 text-[34px] text-foreground tabular-nums leading-none tracking-[-0.03em] sm:text-[40px]">
				{formatScore(score)}
				<span className="ml-1.5 text-base text-foreground/60 tracking-normal">
					of {scale}
				</span>
			</span>
		</div>
	);
}

/** Why there is no check, or why the last one gave no score. */
function StatusNotice({ data }: { data: DomainRatingOverview }) {
	if (!data.domain) {
		return (
			<AdminNotice>
				Not set up. The site address of this server (SITE_URL) is not a public
				domain, so there is nothing to score.
			</AdminNotice>
		);
	}
	if (!data.configured) {
		return (
			<AdminNotice>
				Not set up. Set OPEN_PAGE_RANK_API_KEY on the server to store a score
				every day.
			</AdminNotice>
		);
	}
	const { lastCheck } = data;
	if (lastCheck && lastCheck.outcome !== "stored") {
		return (
			<AdminNotice tone="warning">
				No score was stored on {formatDay(lastCheck.day)}.{" "}
				{NO_SCORE_REASONS[lastCheck.outcome]}
			</AdminNotice>
		);
	}
	return data.current ? null : (
		<AdminNotice>
			No scores yet. The first one is stored after the next daily check.
		</AdminNotice>
	);
}

/**
 * The admin Domain rating page: the score of our domain now, its all-time
 * high and the stored score of each day.
 */
export function DomainRatingView({ data }: { data: DomainRatingOverview }) {
	const { current, domain, high, history, mailOn, scale, source } = data;
	return (
		<AdminPage width="narrow">
			<AdminPageHeader
				subtitle={
					<>
						{domain ? `The score of ${domain}, checked once a day. ` : ""}
						Source:{" "}
						<a
							className="underline underline-offset-4"
							href={source.url}
							rel="noopener noreferrer"
							target="_blank"
						>
							{source.name}
						</a>
						.
					</>
				}
				title="Domain rating"
			/>

			<StatusNotice data={data} />

			{current && high && (
				<>
					<AdminPanel className="grid grid-cols-2 gap-x-6 gap-y-10 sm:p-9">
						<Figure
							label="Current score"
							note={
								current.asOf
									? `Measured ${formatDay(current.asOf)}`
									: `Stored ${formatDay(current.day)}`
							}
							scale={scale}
							score={current.score}
						/>
						<Figure
							label="All-time high"
							note={`First reached ${formatDay(high.day)}`}
							scale={scale}
							score={high.score}
						/>
					</AdminPanel>

					<AdminSection
						description="The source measures about once a month, so the score moves in steps. Days are in Singapore time."
						title="History"
					>
						<AdminPanel>
							{history.length > 1 ? (
								<RatingChart history={history} scale={scale} />
							) : (
								<p className="text-[15px] text-foreground/60">
									One score so far. The chart starts with the second.
								</p>
							)}
						</AdminPanel>
						<p className="text-foreground/60 text-sm">
							{mailOn
								? "The team gets an email when a score beats the all-time high."
								: "The email about a new all-time high is off on this server."}
						</p>
					</AdminSection>
				</>
			)}
		</AdminPage>
	);
}
