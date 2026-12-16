/**
 * Finds a news story that another outlet already covered. Two stories are
 * the same when two different outlets posted them close together and their
 * titles and the start of their summaries share enough rare words (a
 * product name, a company, a number). One outlet never writes the same
 * story twice in a few days, so its own stories never match each other.
 * Pure, so the scraper and the cleanup script decide the same way.
 */

export interface StoryLike {
	id: string;
	/** The outlet: its name or the host of its URL. */
	outlet?: string | null;
	postedAt: Date | string;
	summary?: string | null;
	title: string;
}

export interface StoryMatch {
	id: string;
	score: number;
}

/** How far apart two outlets may post the same story. */
export const SAME_STORY_WINDOW_HOURS = 72;
/**
 * Cosine score from which two stories count as one. Set from the published
 * feed: below it, a launch and a follow-up about the same product ("Claude
 * 3.7 Sonnet is out" and "Windsurf adds Claude 3.7 Sonnet") score as high
 * as two outlets on one launch, and only a person can tell them apart.
 */
export const SAME_STORY_THRESHOLD = 0.75;
const SUMMARY_CHARS = 280;
const TITLE_WEIGHT = 2;
const HOUR_MS = 3_600_000;
const TRAILING_MARKS = new Set([".", "'", "\u2019"]);
const TOKEN_RE = /[\p{L}\p{N}][\p{L}\p{N}.+-]*[\p{L}\p{N}+]|[\p{L}\p{N}]/gu;

const STOP_WORDS = new Set(
	`a about after ahead all also an and any are as at be been but by can could
did do does for from get gets has have how in into is it its it's just like
long make makes more most new news not now of off on one only or our out over
own per said say says so some than that the their them then there these they
this those through to too two up us use used using via was way we were what
when where which while who why will with without would year years you your
adds add added announces announced launches launched launch introduces
introduced releases released release rolls rolled out ships shipped unveils
unveiled brings lets letting now available today update updates first latest
company companies users user people based plan plans`.split(/\s+/)
);

function stem(word: string): string {
	if (word.length > 4 && word.endsWith("ies")) {
		return `${word.slice(0, -3)}y`;
	}
	if (word.length > 3 && word.endsWith("s") && !word.endsWith("ss")) {
		return word.slice(0, -1);
	}
	return word;
}

function trimTrailingMarks(value: string): string {
	let end = value.length;
	while (end > 0 && TRAILING_MARKS.has(value.charAt(end - 1))) {
		end--;
	}
	return value.slice(0, end);
}

/** Content words of a text, lower case, stemmed, stop words out. */
export function storyWords(text: string): string[] {
	const words: string[] = [];
	for (const raw of text.toLowerCase().match(TOKEN_RE) ?? []) {
		const bare = trimTrailingMarks(raw);
		const word = stem(bare);
		if (word.length > 1 && !STOP_WORDS.has(word) && !STOP_WORDS.has(bare)) {
			words.push(word);
		}
	}
	return words;
}

function termCounts(story: StoryLike): Map<string, number> {
	const counts = new Map<string, number>();
	for (const word of storyWords(story.title)) {
		counts.set(word, (counts.get(word) ?? 0) + TITLE_WEIGHT);
	}
	const summary = (story.summary ?? "").slice(0, SUMMARY_CHARS);
	for (const word of storyWords(summary)) {
		counts.set(word, (counts.get(word) ?? 0) + 1);
	}
	return counts;
}

const WWW_RE = /^www\./;
const PERSONAL_HOSTS = new Set([
	"x.com",
	"twitter.com",
	"youtube.com",
	"reddit.com",
	"linkedin.com",
	"medium.com",
	"github.com",
	"threads.net",
	"bsky.app",
]);

/**
 * The outlet of a story URL: its host without www, or the account on a
 * site where anyone posts ("x.com/openai").
 */
export function storyOutlet(url: string): string {
	try {
		const parsed = new URL(url);
		const host = parsed.hostname.toLowerCase().replace(WWW_RE, "");
		if (!PERSONAL_HOSTS.has(host)) {
			return host;
		}
		const account = parsed.pathname.split("/").find(Boolean) ?? "";
		return `${host}/${account.toLowerCase()}`;
	} catch {
		return url;
	}
}

const OUTLET_DROP_RE = /^www\.|[^\p{L}\p{N}.]+/gu;

function outletKey(story: StoryLike): string {
	return (story.outlet ?? "").toLowerCase().replace(OUTLET_DROP_RE, "");
}

function timeOf(value: Date | string): number {
	return value instanceof Date ? value.getTime() : Date.parse(value);
}

/**
 * Compares stories against each other. Rare words weigh more: the corpus
 * says how rare a word is, so "Gemini" in a week of Gemini stories counts
 * less than "Skydive".
 */
export class StoryMatcher {
	private readonly docFreq = new Map<string, number>();
	private readonly vectors = new Map<string, Map<string, number>>();
	private readonly stories: StoryLike[] = [];

	constructor(stories: readonly StoryLike[] = []) {
		for (const story of stories) {
			this.add(story);
		}
	}

	add(story: StoryLike): void {
		const counts = termCounts(story);
		for (const word of counts.keys()) {
			this.docFreq.set(word, (this.docFreq.get(word) ?? 0) + 1);
		}
		this.vectors.set(story.id, counts);
		this.stories.push(story);
	}

	private weight(word: string): number {
		const total = this.stories.length + 1;
		const seen = (this.docFreq.get(word) ?? 0) + 1;
		return Math.log(1 + total / seen);
	}

	private vector(counts: Map<string, number>): Map<string, number> {
		const out = new Map<string, number>();
		for (const [word, count] of counts) {
			out.set(word, count * this.weight(word));
		}
		return out;
	}

	/** Cosine similarity of two stories, 0 to 1. */
	score(a: StoryLike, b: StoryLike): number {
		const va = this.vector(this.vectors.get(a.id) ?? termCounts(a));
		const vb = this.vector(this.vectors.get(b.id) ?? termCounts(b));
		let dot = 0;
		for (const [word, value] of va) {
			dot += value * (vb.get(word) ?? 0);
		}
		const norm = (v: Map<string, number>) =>
			Math.sqrt([...v.values()].reduce((sum, x) => sum + x * x, 0));
		const denominator = norm(va) * norm(vb);
		return denominator === 0 ? 0 : dot / denominator;
	}

	/** The closest earlier story within the window, or null. */
	findSame(
		story: StoryLike,
		options: { threshold?: number; windowHours?: number } = {}
	): StoryMatch | null {
		const threshold = options.threshold ?? SAME_STORY_THRESHOLD;
		const windowMs = (options.windowHours ?? SAME_STORY_WINDOW_HOURS) * HOUR_MS;
		const at = timeOf(story.postedAt);
		const outlet = outletKey(story);
		let best: StoryMatch | null = null;
		for (const other of this.stories) {
			if (other.id === story.id || (outlet && outletKey(other) === outlet)) {
				continue;
			}
			if (Math.abs(timeOf(other.postedAt) - at) > windowMs) {
				continue;
			}
			const score = this.score(story, other);
			if (score >= threshold && (!best || score > best.score)) {
				best = { id: other.id, score };
			}
		}
		return best;
	}
}
