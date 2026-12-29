/**
 * The candidate links the discord-link, telegram-link and bulk-text skills
 * answer with: found and cleaned by the rules of the bulk pipeline, then
 * each checked to be a public https address.
 */
import { collectShares, type SourceMessage } from "../bulk/shares.ts";
import { assertPublicHttpsUrl } from "../component-libraries-fetch.ts";
import { errorMessage } from "../error-text.ts";

/** A link that was left out, with the reason in plain words. */
export interface LinkProblem {
	reason: string;
	url: string;
}

export interface CandidateUrls {
	/** Links that are not a public https address, or do not resolve. */
	skipped: LinkProblem[];
	/** Cleaned links, each once, in the order they were found. */
	urls: string[];
}

/** Throws when a link is not a public https address. */
export type UrlCheck = (url: string) => Promise<unknown>;

export async function publicCandidates(
	found: readonly string[],
	checkUrl: UrlCheck = assertPublicHttpsUrl
): Promise<CandidateUrls> {
	const problems = await Promise.all(
		found.map((url) =>
			checkUrl(url).then(
				() => null,
				(error: unknown): LinkProblem => ({ reason: errorMessage(error), url })
			)
		)
	);
	return {
		skipped: problems.filter((problem) => problem !== null),
		urls: found.filter((_url, index) => problems[index] === null),
	};
}

/** The candidate links of the text, embeds and link lists of messages. */
export function messageCandidates(
	messages: readonly SourceMessage[],
	checkUrl?: UrlCheck
): Promise<CandidateUrls> {
	return publicCandidates(
		collectShares(messages).map((share) => share.url),
		checkUrl
	);
}
