/**
 * The picks store in memory for the send tests, next to MemorySendStore:
 * profiles by account id, candidates made from the issue's own picks, the
 * queue read from the send store's rows and the issue's links stored on
 * the send store's issue, so the loop and the picks part see one issue.
 */
import {
	type ActivitySignal,
	buildProfile,
} from "@updatenight/db/for-you/weights";
import type { InterestTopicId } from "@updatenight/types/interests";
import type { IssueContent } from "@updatenight/types/newsletter";
import type { ForYouCandidates } from "./for-you.ts";
import type { NewIssueLink, PicksStore } from "./send-picks.ts";
import { type MemorySendStore, NOW } from "./send-store.fixtures.ts";

/** A profile as readInterestProfile builds it, from ticked topics and saves. */
export function profileOf(input: {
	saves?: ActivitySignal[];
	topics?: InterestTopicId[];
}) {
	return buildProfile({
		interests: { topics: input.topics ?? [], kinds: [], mode: "auto" },
		now: NOW,
		saves: input.saves ?? [],
		views: [],
	});
}

/** The topics each pick of SAMPLE_CONTENT is about, by entry or news id. */
const SAMPLE_TOPICS: Record<string, InterestTopicId[]> = {
	e1: ["developer-tools"],
	n1: ["llms"],
};

/** Candidates of an issue's own picks with the sample topics; pure. */
export function sampleCandidates(
	content: Pick<IssueContent, "news" | "tools">
): ForYouCandidates {
	return {
		tools: content.tools.map((pick) => ({
			pick,
			kind: pick.kind,
			relatedEntryIds: [],
			topics: SAMPLE_TOPICS[pick.entryId] ?? [],
		})),
		stories: content.news.map((pick) => ({
			pick,
			relatedEntryIds: [],
			topics: SAMPLE_TOPICS[pick.newsId] ?? [],
		})),
	};
}

export class MemoryPicksStore implements PicksStore {
	private readonly sends: MemorySendStore;
	/** Profiles by account id; an account without one has nothing to pick by. */
	readonly profiles = new Map<string, ReturnType<typeof profileOf>>();
	/** Accounts whose profile read throws. */
	readonly broken = new Set<string>();
	/** Every account id whose profile was read, in order. */
	readonly profileReads: string[] = [];
	/** Every call of upcomingAccounts. */
	upcomingCalls = 0;
	candidateReads = 0;
	storeCalls = 0;

	constructor(sends: MemorySendStore) {
		this.sends = sends;
	}

	candidates(content: IssueContent): Promise<ForYouCandidates> {
		this.candidateReads++;
		return Promise.resolve(sampleCandidates(content));
	}

	profile(userId: string) {
		this.profileReads.push(userId);
		if (this.broken.has(userId)) {
			return Promise.reject(new Error("profile read failed"));
		}
		return Promise.resolve(this.profiles.get(userId) ?? null);
	}

	upcomingAccounts(issueId: string, fromDeliveryId: string, limit: number) {
		this.upcomingCalls++;
		const rows = this.sends.deliveries
			.filter(
				(row) =>
					row.issueId === issueId &&
					row.status === "queued" &&
					row.id >= fromDeliveryId
			)
			.sort((a, b) => a.id.localeCompare(b.id))
			.slice(0, limit);
		return Promise.resolve(
			rows.flatMap((row) => {
				const reader = this.sends.readers.find(
					(candidate) => candidate.id === row.subscriberId
				);
				return reader?.userId ? [reader.userId] : [];
			})
		);
	}

	/** The guarded push of the database store: a stored url is left alone. */
	storeLinks(issueId: string, links: readonly NewIssueLink[]) {
		this.storeCalls++;
		const issue = this.sends.issue(issueId);
		for (const link of links) {
			if (!issue.links.some((stored) => stored.url === link.url)) {
				issue.links.push({ url: link.url });
			}
		}
		return Promise.resolve(issue.links.map((link) => ({ url: link.url })));
	}
}
