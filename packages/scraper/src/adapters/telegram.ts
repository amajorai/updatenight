import { env } from "@updatenight/env/server";

interface TelegramPost {
	channel: string;
	date: string;
	id: string;
	text: string;
}

const urlRegex = /https?:\/\/[^\s<>"{}|\\^`[\]]+/g;

export async function fetchTelegramPosts(days = 7): Promise<TelegramPost[]> {
	const relayUrl = env.TG_RELAY_URL;
	const token = env.TG_RELAY_TOKEN;
	if (!(relayUrl && token)) {
		throw new Error("TG_RELAY_URL or TG_RELAY_TOKEN not set");
	}

	const res = await fetch(
		`${relayUrl}/posts?days=${days}&channel=all&token=${token}`
	);
	if (!res.ok) {
		throw new Error(`Telegram relay error: ${res.status}`);
	}
	return res.json() as Promise<TelegramPost[]>;
}

export async function ingestTelegramPosts(days = 7): Promise<number> {
	const posts = await fetchTelegramPosts(days);
	const { connectMongo, RawSource } = await import("@updatenight/db");
	await connectMongo();

	let count = 0;
	for (const post of posts) {
		const urls = [...new Set(post.text.match(urlRegex) ?? [])];
		const sourceDate = new Date(post.date);
		for (const url of urls) {
			const result = await RawSource.findOneAndUpdate(
				{ kind: "telegram", url },
				{
					$setOnInsert: {
						kind: "telegram",
						ref: post.id,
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
