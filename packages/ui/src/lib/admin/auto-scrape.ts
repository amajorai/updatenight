import type {
	AutoScrapeCandidate,
	AutoScrapeRun,
	AutoScrapeStatus,
	TrendingCandidateState,
} from "@updatenight/types";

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

export function candidateStateVariant(state: TrendingCandidateState) {
	if (state === "qualified") {
		return "brand" as const;
	}
	if (state === "waiting") {
		return "outline" as const;
	}
	return "secondary" as const;
}

export const SOURCE_LABELS: Record<string, string> = {
	"github-trending": "GitHub trending",
	"show-hn": "Show HN",
};

export function signalLabel(candidate: AutoScrapeCandidate): string {
	return candidate.source === "show-hn"
		? `${candidate.signal} points`
		: `${candidate.signal.toLocaleString("en-US")} stars`;
}

const TIME_FORMAT = new Intl.DateTimeFormat("en-SG", {
	day: "numeric",
	month: "short",
	hour: "numeric",
	minute: "2-digit",
});

export function shortTime(iso: string | undefined): string {
	return iso ? TIME_FORMAT.format(new Date(iso)) : "";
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
	return parts.join(" · ") || "Starting";
}

export const TRIGGER_LABELS: Record<string, string> = {
	schedule: "Scheduled",
	admin: "Run now",
	cli: "Command line",
};
