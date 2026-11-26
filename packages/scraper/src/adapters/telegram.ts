import { env } from "@updatenight/env/server";

interface TelegramPost {
	channel: string;
	message_id: number;
	posted_at: string;
	text: string;
	urls?: string[];
}

interface RelayResponse {
	news?: TelegramPost[];
	vault?: TelegramPost[];
}

const TRAILING_SLASH = /\/$/;
const urlRegex = /https?:\/\/[^\s<>"{}|\\^`[\]]+/g;

export async function fetchTelegramPosts(days = 7): Promise<TelegramPost[]> {
	const relayUrl = env.TG_RELAY_URL;
	const token = env.TG_RELAY_TOKEN;
	if (!(relayUrl && token)) {
		throw new Error("TG_RELAY_URL or TG_RELAY_TOKEN not set");
	}

	const url = new URL(`${relayUrl.replace(TRAILING_SLASH, "")}/posts`);
	url.searchParams.set("days", String(days));
	url.searchParams.set("channel", "all");
	const res = await fetch(url, {
		headers: { Authorization: `Bearer ${token}` },
		redirect: "error",
	});
	if (!res.ok) {
		throw new Error(`Telegram relay error: ${res.status}`);
	}
	// The relay groups posts by channel: { range, counts, news: [...], vault: [...] }.
	const data = (await res.json()) as RelayResponse;
	return [...(data.news ?? []), ...(data.vault ?? [])];
}

export async function ingestTelegramPosts(days = 7): Promise<number> {
	const posts = await fetchTelegramPosts(days);
	const { connectMongo, RawSource } = await import("@updatenight/db");
	await connectMongo();

	let count = 0;
	for (const post of posts) {
		// Relay pre-extracts urls; fall back to scanning text if absent.
		const urls =
			post.urls && post.urls.length > 0
				? [...new Set(post.urls)]
				: [...new Set(post.text.match(urlRegex) ?? [])];
		const sourceDate = new Date(post.posted_at);
		for (const url of urls) {
			const result = await RawSource.findOneAndUpdate(
				{ kind: "telegram", url },
				{
					$setOnInsert: {
						kind: "telegram",
						ref: String(post.message_id),
						url,
						rawText: post.text,
						processed: false,
						sourceDate,
					},
				},
				{ upsert: true, includeResultMetadata: true }
			);
			if (result.lastErrorObject?.updatedExisting === false) {
				count++;
			}
		}
	}
	return count;
}
