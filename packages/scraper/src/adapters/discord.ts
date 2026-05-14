import { env } from "@updatenight/env/server";

interface DiscordMessage {
	author: { username: string };
	channel_id: string;
	content: string;
	id: string;
	timestamp: string;
}

const urlRegex = /https?:\/\/[^\s<>"{}|\\^`[\]]+/g;

export function extractUrlsFromText(text: string): string[] {
	return [...new Set(text.match(urlRegex) ?? [])];
}

export async function processDiscordMessage(
	message: DiscordMessage
): Promise<void> {
	const urls = extractUrlsFromText(message.content);
	if (urls.length === 0) {
		return;
	}

	const { connectMongo, RawSource } = await import("@updatenight/db");
	await connectMongo();

	const sourceDate = new Date(message.timestamp);
	for (const url of urls) {
		await RawSource.findOneAndUpdate(
			{ kind: "discord", url },
			{
				$setOnInsert: {
					kind: "discord",
					ref: message.id,
					url,
					rawText: message.content,
					processed: false,
					sourceDate,
				},
			},
			{ upsert: true }
		);
	}
}

export async function fetchDiscordChannelMessages(
	channelId: string,
	limit = 100
): Promise<DiscordMessage[]> {
	const token = env.DISCORD_BOT_TOKEN;
	if (!token) {
		throw new Error("DISCORD_BOT_TOKEN not set");
	}

	const res = await fetch(
		`https://discord.com/api/v10/channels/${channelId}/messages?limit=${limit}`,
		{ headers: { Authorization: `Bot ${token}` } }
	);
	if (!res.ok) {
		throw new Error(`Discord API error: ${res.status}`);
	}
	return res.json() as Promise<DiscordMessage[]>;
}

export async function ingestDiscordChannel(channelId: string): Promise<number> {
	const messages = await fetchDiscordChannelMessages(channelId);
	let count = 0;
	for (const msg of messages) {
		const urls = extractUrlsFromText(msg.content);
		if (urls.length > 0) {
			await processDiscordMessage(msg);
			count += urls.length;
		}
	}
	return count;
}

export async function ingestAllDiscordChannels(): Promise<void> {
	const channelIds = (env.DISCORD_CHANNELS ?? "")
		.split(",")
		.map((s: string) => s.trim())
		.filter(Boolean);
	for (const channelId of channelIds) {
		await ingestDiscordChannel(channelId);
	}
}
