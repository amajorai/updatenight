/**
 * Where the automatic scrape sees tools trending: GitHub trending (today
 * and this week) and the Show HN list of Hacker News. Each gives candidates
 * only; a candidate becomes a catalog row when its YouTube check passes.
 * Parsing is pure and tolerant; fetching goes through the guarded fetch.
 */
import { canonicalizeUrl } from "../bulk/canonical-url.ts";
import { clipText } from "../bulk/clip-text.ts";
import { decodeEntities, htmlToText } from "../bulk/page-text.ts";
import { runPool } from "../bulk/run-pool.ts";
import { BROWSER_USER_AGENT, type FetchText } from "./http.ts";

export type CandidateSource = "github-trending" | "show-hn";

export interface TrendingCandidateInput {
	description?: string;
	name: string;
	owner?: string;
	/** Stars in the trending period, or points on Show HN. */
	signal: number;
	source: CandidateSource;
	/** Canonical address of the tool: its GitHub repo or its homepage. */
	url: string;
}

const GITHUB_TRENDING_PAGES = [
	"https://github.com/trending?since=daily",
	"https://github.com/trending?since=weekly",
];
const SHOW_HN_LIST = "https://hacker-news.firebaseio.com/v0/showstories.json";
const HN_ITEM = (id: number) =>
	`https://hacker-news.firebaseio.com/v0/item/${id}.json`;
/** Show HN posts read per run, from the top of the list. */
export const SHOW_HN_READ = 60;
/** Points a Show HN post needs before its tool is checked at all. */
export const SHOW_HN_MIN_POINTS = 50;
const MAX_DESCRIPTION = 400;

const ARTICLE_RE =
	/<article\b[^>]*class="[^"]*Box-row[^"]*"[^>]*>([\s\S]*?)<\/article>/gi;
const REPO_LINK_RE = /<h2\b[^>]*>\s*<a\b[^>]*\bhref="\/([\w.-]+)\/([\w.-]+)"/i;
const DESCRIPTION_RE = /<p\b[^>]*>([\s\S]*?)<\/p>/i;
const PERIOD_STARS_RE = /([\d,]+)\s+stars?\s+(?:today|this week|this month)/i;
const SHOW_HN_PREFIX_RE = /^\s*show\s+hn\s*[:–—-]\s*/i;
/** Where the name in a Show HN title ends: a dash, colon, comma or bracket. */
const NAME_END_RE = /\s[–—-]\s|[:,([|]|\s+–|\s+—/;
const WWW_RE = /^www\./;
const MAX_NAME_WORDS = 5;
const HN_CONCURRENCY = 6;
const SPACES_RE = /\s+/g;
const COMMAS_RE = /,/g;

function plain(html: string | undefined, max: number): string | undefined {
	if (!html) {
		return;
	}
	return clipText(
		htmlToText(decodeEntities(html), max * 4)
			.replace(SPACES_RE, " ")
			.trim(),
		max
	);
}

/** The repos of one GitHub trending page, in page order. */
export function parseGithubTrending(html: string): TrendingCandidateInput[] {
	const found: TrendingCandidateInput[] = [];
	for (const match of html.matchAll(ARTICLE_RE)) {
		const body = match[1] ?? "";
		const link = REPO_LINK_RE.exec(body);
		const owner = link?.[1];
		const repo = link?.[2];
		if (!(owner && repo)) {
			continue;
		}
		const url = canonicalizeUrl(`https://github.com/${owner}/${repo}`);
		if (!url) {
			continue;
		}
		const description = plain(DESCRIPTION_RE.exec(body)?.[1], MAX_DESCRIPTION);
		const stars = Number(
			(PERIOD_STARS_RE.exec(body)?.[1] ?? "0").replace(COMMAS_RE, "")
		);
		found.push({
			source: "github-trending",
			url,
			name: repo,
			owner,
			signal: Number.isFinite(stars) ? stars : 0,
			...(description ? { description } : {}),
		});
	}
	return found;
}

/** The tool name of a Show HN title: the words before the first separator. */
export function showHnName(title: string): string | null {
	const rest = title.replace(SHOW_HN_PREFIX_RE, "");
	if (rest === title) {
		return null;
	}
	const name = (rest.split(NAME_END_RE)[0] ?? "").trim();
	const words = name.split(SPACES_RE).filter(Boolean);
	return words.length > 0 && words.length <= MAX_NAME_WORDS ? name : null;
}

/** Hosts that give each project a subdomain; the subdomain is the owner. */
const PROJECT_HOSTS = [
	"github.io",
	"gitlab.io",
	"vercel.app",
	"netlify.app",
	"pages.dev",
	"workers.dev",
	"fly.dev",
	"onrender.com",
	"herokuapp.com",
	"itch.io",
	"substack.com",
];

/** The owner a Show HN link names: the GitHub owner, else the site name. */
export function ownerOfUrl(url: string): string | undefined {
	try {
		const parsed = new URL(url);
		const host = parsed.hostname.replace(WWW_RE, "");
		if (host === "github.com" || host === "gitlab.com") {
			return parsed.pathname.split("/")[1] || undefined;
		}
		const parts = host.split(".");
		const project = PROJECT_HOSTS.find((suffix) => host.endsWith(`.${suffix}`));
		if (project) {
			return parts[0];
		}
		return parts.length >= 2 ? parts.at(-2) : undefined;
	} catch {
		return;
	}
}

interface HnItem {
	dead?: unknown;
	deleted?: unknown;
	score?: unknown;
	text?: unknown;
	title?: unknown;
	type?: unknown;
	url?: unknown;
}

/** A Show HN post as a candidate, or null when it has no tool to check. */
export function showHnCandidate(item: HnItem): TrendingCandidateInput | null {
	if (item.dead || item.deleted || item.type !== "story") {
		return null;
	}
	const score = typeof item.score === "number" ? item.score : 0;
	const title = typeof item.title === "string" ? item.title : "";
	const url = typeof item.url === "string" ? canonicalizeUrl(item.url) : null;
	const name = showHnName(title);
	if (score < SHOW_HN_MIN_POINTS || !url || !name) {
		return null;
	}
	const description = plain(
		typeof item.text === "string" ? item.text : title,
		MAX_DESCRIPTION
	);
	const owner = ownerOfUrl(url);
	return {
		source: "show-hn",
		url,
		name,
		signal: score,
		...(owner ? { owner } : {}),
		...(description ? { description } : {}),
	};
}

async function readJson(fetchText: FetchText, url: string): Promise<unknown> {
	const response = await fetchText(url, { maxBytes: 512 * 1024 });
	if (response.status !== 200) {
		throw new Error(`${url} answered ${response.status}`);
	}
	return JSON.parse(response.text);
}

/** Every repo on the GitHub trending pages; a page that fails is reported. */
export async function fetchGithubTrending(
	fetchText: FetchText,
	onError: (error: unknown) => void
): Promise<TrendingCandidateInput[]> {
	const found: TrendingCandidateInput[] = [];
	for (const page of GITHUB_TRENDING_PAGES) {
		try {
			const response = await fetchText(page, {
				headers: { "user-agent": BROWSER_USER_AGENT },
			});
			if (response.status !== 200) {
				throw new Error(`GitHub trending answered ${response.status}`);
			}
			found.push(...parseGithubTrending(response.text));
		} catch (error) {
			onError(error);
		}
	}
	return found;
}

/** The Show HN posts with enough points; a post that fails is left out. */
export async function fetchShowHn(
	fetchText: FetchText,
	onError: (error: unknown) => void
): Promise<TrendingCandidateInput[]> {
	let ids: number[];
	try {
		const list = await readJson(fetchText, SHOW_HN_LIST);
		ids = (Array.isArray(list) ? list : [])
			.filter((id): id is number => Number.isInteger(id))
			.slice(0, SHOW_HN_READ);
	} catch (error) {
		onError(error);
		return [];
	}
	const found: TrendingCandidateInput[] = [];
	await runPool(
		ids,
		HN_CONCURRENCY,
		async (id) => {
			try {
				const candidate = showHnCandidate(
					(await readJson(fetchText, HN_ITEM(id))) as HnItem
				);
				if (candidate) {
					found.push(candidate);
				}
			} catch (error) {
				onError(error);
			}
		},
		() => false
	);
	return found;
}

/** One candidate per address, keeping the strongest signal. */
export function mergeCandidates(
	lists: readonly TrendingCandidateInput[][]
): TrendingCandidateInput[] {
	const byUrl = new Map<string, TrendingCandidateInput>();
	for (const candidate of lists.flat()) {
		const known = byUrl.get(candidate.url);
		if (!known || candidate.signal > known.signal) {
			byUrl.set(candidate.url, known ? { ...known, ...candidate } : candidate);
		}
	}
	return [...byUrl.values()];
}
