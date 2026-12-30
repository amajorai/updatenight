/** Rows, model answers and pages of the extract stage tests. */
import type { SourceContent } from "./content.ts";
import { type Doc, fakeDeps, okPage } from "./fake-store.ts";

export const URL_LINE_RE = /^URL: (\S+)/;
export const SHARED_AT = new Date("2025-03-01T00:00:00.000Z");

export function catalogRow(url: string, fields: Doc = {}): Doc {
	return {
		kind: "discord",
		url,
		processed: false,
		triage: { type: "catalog", kind: "tool", model: "fake-triage" },
		sourceDate: SHARED_AT,
		rawPayload: {
			channelName: "tools",
			text: url,
			messageId: `m-${url}`,
			messageIds: [`m-${url}`],
			shares: 1,
			embeds: [],
		},
		...fields,
	};
}

export function product(overrides: Doc = {}): Doc {
	return {
		verdict: "entry",
		kind: "tool",
		name: "Acme",
		tagline: "Deploy previews for every pull request",
		description: "Acme builds a preview deployment for each pull request.",
		homepageUrl: "https://acme.dev",
		pricing: "freemium",
		categories: ["devops", "Developer Tools"],
		tags: ["Preview Deploys"],
		confidence: 0.9,
		...overrides,
	};
}

/** Answers by the URL line of the extract prompt. */
function answerByUrl(table: Record<string, Doc | Error>) {
	return (prompt: string) => {
		const url = URL_LINE_RE.exec(prompt)?.[1] ?? "";
		const answer = table[url] ?? product();
		if (answer instanceof Error) {
			throw answer;
		}
		return answer;
	};
}

export function unreadable(url: string, error = "timeout"): SourceContent {
	return { state: "unreadable", url, text: "", meta: {}, error };
}

export function setup(
	table: Record<string, Doc | Error> = {},
	pages: Record<string, SourceContent> = {}
) {
	return fakeDeps({
		answer: answerByUrl(table),
		content: (url) => pages[url] ?? okPage(url),
	});
}
