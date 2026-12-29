import type { UIMessage } from "ai";

/**
 * The page a question is asked from, as the chat sends it: its address, its
 * title for the chip, and the text the member picked to quote. The server
 * loads what the page says itself (packages/api agent-page-context.ts).
 * No React here.
 */

export const PAGE_CONTEXT_PART = "data-page-context";
const MAX_PATH = 500;
const MAX_TITLE = 160;
const MAX_QUOTE = 1500;

export interface AgentPage {
	path: string;
	title: string;
}

/** The data of a message's page part. */
export interface PageContextData extends AgentPage {
	quote?: string;
	/** False when the member took the page off and sent the quote alone. */
	shared?: boolean;
}

/** The filters of the list pages. Any other parameter stays in the browser. */
const LIST_PARAMS = [
	"type",
	"view",
	"kind",
	"category",
	"origin",
	"q",
	"sort",
	"page",
];
const SITE_PATH = /^\/(?![/\\])[^\s<>"'`\\]*$/;
const TITLE_SUFFIX = / \| Update Night$/;
const SPACES = /\s+/g;

/** The address to send, or null when it has none the server would take. */
export function agentPagePath(
	pathname: string,
	params: URLSearchParams | null
): string | null {
	const kept = new URLSearchParams();
	for (const name of LIST_PARAMS) {
		const value = params?.get(name);
		if (value) {
			kept.set(name, value);
		}
	}
	const query = kept.toString();
	for (const path of query ? [`${pathname}?${query}`, pathname] : [pathname]) {
		if (path.length <= MAX_PATH && SITE_PATH.test(path)) {
			return path;
		}
	}
	return null;
}

/** The page's own title, without the site's name behind it. */
export function agentPageTitle(documentTitle: string, path: string): string {
	if (path === "/") {
		return "Home";
	}
	const title = documentTitle
		.replace(TITLE_SUFFIX, "")
		.replace(SPACES, " ")
		.trim()
		.slice(0, MAX_TITLE)
		.trim();
	return title || path.slice(0, MAX_TITLE);
}

/** Selected text as a quote: on one line, at most the length the chat takes. */
export function quoteText(selected: string): string {
	return selected.replace(SPACES, " ").trim().slice(0, MAX_QUOTE).trim();
}

/** The parts that go before the question's text; none without page or quote. */
export function pageContextParts({
	page,
	quote,
	shared,
}: {
	page: AgentPage | null;
	quote: string | null;
	shared: boolean;
}): { data: PageContextData; type: typeof PAGE_CONTEXT_PART }[] {
	if (!(page && (shared || quote))) {
		return [];
	}
	return [
		{
			type: PAGE_CONTEXT_PART,
			data: {
				...page,
				...(quote ? { quote } : {}),
				...(shared ? {} : { shared: false }),
			},
		},
	];
}

/** The page a sent or saved message came from; null for messages before it. */
export function pageContextOf(message: UIMessage): PageContextData | null {
	for (const part of message.parts ?? []) {
		if (part.type !== PAGE_CONTEXT_PART) {
			continue;
		}
		const data = (part as { data?: Partial<PageContextData> | null }).data;
		if (
			typeof data?.path === "string" &&
			SITE_PATH.test(data.path) &&
			typeof data.title === "string"
		) {
			return {
				path: data.path,
				title: data.title,
				...(typeof data.quote === "string" ? { quote: data.quote } : {}),
				...(data.shared === false ? { shared: false } : {}),
			};
		}
	}
	return null;
}
