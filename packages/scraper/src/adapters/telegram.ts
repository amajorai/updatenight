import { env } from "@updatenight/env/server";
import {
	parseRelayResponse,
	type TelegramRelayPost,
} from "../bulk/telegram-source.ts";

const TRAILING_SLASH = /\/$/;

/** The relay keeps at most 90 days; asking for more returns the same. */
export const TELEGRAM_RELAY_MAX_DAYS = 90;
const RELAY_LIMIT = 5000;

export async function fetchTelegramPosts(
	days = TELEGRAM_RELAY_MAX_DAYS,
	limit = RELAY_LIMIT
): Promise<TelegramRelayPost[]> {
	const relayUrl = env.TG_RELAY_URL;
	const token = env.TG_RELAY_TOKEN;
	if (!(relayUrl && token)) {
		throw new Error("TG_RELAY_URL or TG_RELAY_TOKEN not set");
	}

	const url = new URL(`${relayUrl.replace(TRAILING_SLASH, "")}/posts`);
	url.searchParams.set("days", String(days));
	url.searchParams.set("channel", "all");
	url.searchParams.set("limit", String(limit));
	const res = await fetch(url, {
		headers: { Authorization: `Bearer ${token}` },
		redirect: "error",
	});
	if (!res.ok) {
		throw new Error(`Telegram relay error: ${res.status}`);
	}
	// The relay groups posts by channel: { range, counts, news: [...], vault: [...] }.
	return parseRelayResponse(await res.json());
}

/**
 * Stores every URL the relay holds as a RawSource (stage 1 of the bulk
 * pipeline) and returns how many rows are new.
 */
export async function ingestTelegramPosts(
	days = TELEGRAM_RELAY_MAX_DAYS
): Promise<number> {
	const { loadPipelineDeps } = await import("../bulk/deps.ts");
	const { ingestMessages } = await import("../bulk/ingest.ts");
	const { relayPostsToSources } = await import("../bulk/telegram-source.ts");
	const deps = await loadPipelineDeps();
	await deps.connect();
	const posts = await fetchTelegramPosts(days);
	const result = await ingestMessages(deps, relayPostsToSources(posts));
	return result.inserted;
}
