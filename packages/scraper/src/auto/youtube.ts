/**
 * Searches YouTube for the recent videos about a tool, keyless, through the
 * same search API the YouTube website calls. Only videos uploaded in the
 * last RECENT_DAYS count. The parsing is pure and tested on a saved answer.
 */
import { BROWSER_USER_AGENT, type FetchText } from "./http.ts";
import type { YoutubeVideo } from "./youtube-rules.ts";

const SEARCH_URL =
	"https://www.youtube.com/youtubei/v1/search?prettyPrint=false";
const CLIENT_VERSION = "2.20250101.00.00";
/** Search filter "upload date: this month" and "type: video". */
const THIS_MONTH_VIDEOS = "EgQIBBAB";
/** Videos older than this do not show a tool is trending now. */
export const RECENT_DAYS = 31;
const MAX_ANSWER_BYTES = 6 * 1024 * 1024;
const AGE_RE = /(\d+)\s+(second|minute|hour|day|week|month|year)s?\s+ago/i;
const DAYS_PER_UNIT: Record<string, number> = {
	second: 0,
	minute: 0,
	hour: 0,
	day: 1,
	week: 7,
	month: 30,
	year: 365,
};

/** Days since upload from a text like "3 weeks ago", or null when unknown. */
export function ageInDays(text: string | undefined): number | null {
	const match = AGE_RE.exec(text ?? "");
	if (!match) {
		return null;
	}
	const unit = DAYS_PER_UNIT[(match[2] ?? "").toLowerCase()];
	return unit === undefined ? null : Number(match[1]) * unit;
}

interface Runs {
	runs?: Array<{
		navigationEndpoint?: { browseEndpoint?: { browseId?: unknown } };
		text?: unknown;
	}>;
	simpleText?: unknown;
}

interface VideoRenderer {
	longBylineText?: Runs;
	ownerText?: Runs;
	publishedTimeText?: Runs;
	title?: Runs;
	videoId?: unknown;
}

function text(value: Runs | undefined): string {
	if (typeof value?.simpleText === "string") {
		return value.simpleText;
	}
	return (value?.runs ?? [])
		.map((run) => (typeof run.text === "string" ? run.text : ""))
		.join("");
}

function channelOf(renderer: VideoRenderer): { id: string; name: string } {
	const run = (renderer.ownerText ?? renderer.longBylineText)?.runs?.[0];
	const id = run?.navigationEndpoint?.browseEndpoint?.browseId;
	return {
		id: typeof id === "string" ? id : "",
		name: typeof run?.text === "string" ? run.text : "",
	};
}

/** Every videoRenderer anywhere in the answer, in order. */
function renderers(
	node: unknown,
	found: VideoRenderer[] = []
): VideoRenderer[] {
	if (Array.isArray(node)) {
		for (const item of node) {
			renderers(item, found);
		}
	} else if (node && typeof node === "object") {
		for (const [key, value] of Object.entries(node)) {
			if (key === "videoRenderer" && value && typeof value === "object") {
				found.push(value as VideoRenderer);
			} else {
				renderers(value, found);
			}
		}
	}
	return found;
}

/** The recent videos of a search answer; anything else in it is ignored. */
export function parseSearchAnswer(answer: unknown): YoutubeVideo[] {
	const videos: YoutubeVideo[] = [];
	for (const renderer of renderers(answer)) {
		const id = renderer.videoId;
		const title = text(renderer.title).trim();
		const age = ageInDays(text(renderer.publishedTimeText));
		if (typeof id !== "string" || !title || age === null || age > RECENT_DAYS) {
			continue;
		}
		const channel = channelOf(renderer);
		videos.push({
			id,
			title,
			channelId: channel.id,
			channelName: channel.name,
		});
	}
	return videos;
}

/** The recent videos YouTube finds for `query`. Throws when YouTube refuses. */
export async function searchYoutube(
	fetchText: FetchText,
	query: string
): Promise<YoutubeVideo[]> {
	const response = await fetchText(SEARCH_URL, {
		method: "POST",
		maxBytes: MAX_ANSWER_BYTES,
		headers: { "user-agent": BROWSER_USER_AGENT },
		body: JSON.stringify({
			context: {
				client: {
					clientName: "WEB",
					clientVersion: CLIENT_VERSION,
					hl: "en",
					gl: "US",
				},
			},
			query,
			params: THIS_MONTH_VIDEOS,
		}),
	});
	if (response.status !== 200) {
		throw new Error(`YouTube search answered ${response.status}`);
	}
	return parseSearchAnswer(JSON.parse(response.text));
}
