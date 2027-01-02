import type {
	AutoScrapeCandidate,
	AutoScrapeRun,
	AutoScrapeStatus,
	TrendingCandidateState,
} from "@updatenight/types";
import type { BadgeState } from "@updatenight/ui/lib/badge-classes";

export type {
	AutoScrapeCandidate,
	AutoScrapeRun,
	AutoScrapeStatus,
} from "@updatenight/types";

/** The app's calls behind the Automatic scrape section of the Scrape page. */
export interface AutoScrapeApi {
	run: () => Promise<{ jobId: string }>;
	status: () => Promise<AutoScrapeStatus>;
}

export const CANDIDATE_STATE_LABELS: Record<TrendingCandidateState, string> = {
	qualified: "Qualified",
	waiting: "Waiting for videos",
	known: "Already listed",
	generic: "Name too common",
	rejected: "Not enough videos",
};

/** How each state of a candidate looks as a badge. */
export const CANDIDATE_STATE_BADGE: Record<TrendingCandidateState, BadgeState> =
	{
		qualified: "good",
		waiting: "waiting",
		known: "off",
		generic: "off",
		rejected: "bad",
	};

export const SOURCE_LABELS: Record<string, string> = {
	"github-trending": "GitHub trending",
	"show-hn": "Show HN",
};

export function signalLabel(candidate: AutoScrapeCandidate): string {
	return candidate.source === "show-hn"
		? `${candidate.signal} points`
		: `${candidate.signal.toLocaleString("en-US")} stars`;
}

/** "articles: 1 written, 2 refused, 0 failed", or "" when that step did not run. */
function articlesSummary(run: AutoScrapeRun): string {
	const counts: [number | undefined, string][] = [
		[run.articlesWritten, "written"],
		[run.articlesRefused, "refused"],
		[run.articlesFailed, "failed"],
	];
	const shown = counts.flatMap(([amount, what]) =>
		amount === undefined ? [] : [`${amount} ${what}`]
	);
	return shown.length > 0 ? `articles: ${shown.join(", ")}` : "";
}

/** One line on what a run did, step by step, as far as it got. */
export function runSummary(run: AutoScrapeRun): string {
	const parts: string[] = [];
	if (run.stories !== undefined) {
		parts.push(`${run.stories} new stories`);
	}
	if (run.searchedTools === 0) {
		parts.push("no trending tool due for a YouTube check");
	} else if (run.searchedTools !== undefined) {
		parts.push(
			`${run.qualifiedTools ?? 0} of ${run.searchedTools} tools qualified`
		);
	}
	if (run.newsWritten !== undefined) {
		parts.push(`${run.newsWritten} news written`);
	}
	if (run.entriesWritten !== undefined) {
		parts.push(`${run.entriesWritten} entries written`);
	}
	const articles = articlesSummary(run);
	if (articles) {
		parts.push(articles);
	}
	return parts.join(" · ") || "Starting";
}

export const TRIGGER_LABELS: Record<string, string> = {
	schedule: "Scheduled",
	admin: "Run now",
	cli: "Command line",
};
