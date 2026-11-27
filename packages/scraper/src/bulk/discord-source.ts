import type { ShareEmbed, SourceMessage } from "./shares.ts";

const DISCORD_API = "https://discord.com/api/v10";
const PAGE_SIZE = 100;
const MAX_RATE_LIMIT_RETRIES = 8;

export interface DiscordApiMessage {
	author?: { bot?: boolean; username?: string };
	content?: string;
	embeds?: Array<{
		description?: string;
		provider?: { name?: string };
		title?: string;
		url?: string;
	}>;
	id: string;
	timestamp: string;
}

export interface DiscordFetchDeps {
	fetch: (url: string, init: RequestInit) => Promise<Response>;
	sleep: (ms: number) => Promise<void>;
	token: string;
}

export const defaultSleep = (ms: number): Promise<void> =>
	new Promise((resolve) => setTimeout(resolve, ms));

async function retryAfterMs(response: Response): Promise<number> {
	let seconds = Number(response.headers.get("retry-after"));
	try {
		const body = (await response.json()) as { retry_after?: number };
		if (typeof body.retry_after === "number") {
			seconds = body.retry_after;
		}
	} catch {
		// header only
	}
	if (!Number.isFinite(seconds) || seconds < 0) {
		seconds = 1;
	}
	return Math.ceil(seconds * 1000) + 100;
}

/** GET a Discord API path, waiting out HTTP 429 as Discord asks. */
async function discordGet<T>(path: string, deps: DiscordFetchDeps): Promise<T> {
	for (let attempt = 0; ; attempt++) {
		const response = await deps.fetch(`${DISCORD_API}${path}`, {
			headers: { Authorization: `Bot ${deps.token}` },
			redirect: "error",
		});
		if (response.status === 429 && attempt < MAX_RATE_LIMIT_RETRIES) {
			await deps.sleep(await retryAfterMs(response));
			continue;
		}
		if (!response.ok) {
			throw new Error(`Discord API error ${response.status} on ${path}`);
		}
		return (await response.json()) as T;
	}
}

export async function fetchDiscordChannelName(
	channelId: string,
	deps: DiscordFetchDeps
): Promise<string> {
	const channel = await discordGet<{ name?: string }>(
		`/channels/${encodeURIComponent(channelId)}`,
		deps
	);
	return channel.name ?? channelId;
}

/**
 * The full history of one channel, newest first, paging with the `before`
 * cursor until Discord returns a short page.
 */
export async function fetchDiscordChannelHistory(
	channelId: string,
	deps: DiscordFetchDeps,
	onPage?: (fetched: number) => void
): Promise<DiscordApiMessage[]> {
	const all: DiscordApiMessage[] = [];
	let before: string | undefined;
	for (;;) {
		const query = new URLSearchParams({ limit: String(PAGE_SIZE) });
		if (before) {
			query.set("before", before);
		}
		const page = await discordGet<DiscordApiMessage[]>(
			`/channels/${encodeURIComponent(channelId)}/messages?${query.toString()}`,
			deps
		);
		all.push(...page);
		onPage?.(all.length);
		const last = page.at(-1);
		if (page.length < PAGE_SIZE || !last) {
			return all;
		}
		before = last.id;
	}
}

export function discordMessageToSource(
	message: DiscordApiMessage,
	channelId: string,
	channelName: string
): SourceMessage {
	const embeds: ShareEmbed[] = (message.embeds ?? []).map((embed) => ({
		title: embed.title,
		description: embed.description,
		siteName: embed.provider?.name,
		url: embed.url,
	}));
	return {
		kind: "discord",
		id: message.id,
		channelId,
		channelName,
		author: message.author?.username,
		date: new Date(message.timestamp),
		text: message.content ?? "",
		embeds,
	};
}

export function parseChannelIds(value: string | undefined): string[] {
	return (value ?? "")
		.split(",")
		.map((part) => part.trim())
		.filter(Boolean);
}

/** Every message of every configured channel, as source messages. */
export async function fetchDiscordMessages(
	channelIds: readonly string[],
	deps: DiscordFetchDeps,
	log: (line: string) => void = () => undefined
): Promise<SourceMessage[]> {
	const messages: SourceMessage[] = [];
	for (const channelId of channelIds) {
		const name = await fetchDiscordChannelName(channelId, deps);
		const history = await fetchDiscordChannelHistory(channelId, deps);
		log(`discord #${name}: ${history.length} messages`);
		for (const message of history) {
			messages.push(discordMessageToSource(message, channelId, name));
		}
	}
	return messages;
}
