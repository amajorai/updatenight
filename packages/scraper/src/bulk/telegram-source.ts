import type { ShareEmbed, SourceMessage } from "./shares.ts";

/** One post as the Telegram relay returns it. */
export interface TelegramRelayPost {
	channel: string;
	message_id: number;
	posted_at: string;
	text: string;
	urls?: string[];
}

/**
 * The relay answers `{ range, counts, news: [...], vault: [...] }`; older
 * versions answered a flat array. Both are accepted.
 */
export function parseRelayResponse(data: unknown): TelegramRelayPost[] {
	if (Array.isArray(data)) {
		return data as TelegramRelayPost[];
	}
	if (!data || typeof data !== "object") {
		return [];
	}
	const posts: TelegramRelayPost[] = [];
	for (const [key, value] of Object.entries(data)) {
		if (key === "range" || key === "counts" || !Array.isArray(value)) {
			continue;
		}
		posts.push(...(value as TelegramRelayPost[]));
	}
	return posts;
}

function isRelayPost(post: TelegramRelayPost): boolean {
	return (
		typeof post?.message_id === "number" &&
		typeof post.posted_at === "string" &&
		typeof post.text === "string"
	);
}

export function relayPostToSource(post: TelegramRelayPost): SourceMessage {
	return {
		kind: "telegram",
		id: String(post.message_id),
		channelName: post.channel || "telegram",
		date: new Date(post.posted_at),
		text: post.text,
		embeds: [],
		extraUrls: post.urls ?? [],
	};
}

export function relayPostsToSources(
	posts: readonly TelegramRelayPost[]
): SourceMessage[] {
	return posts.filter(isRelayPost).map(relayPostToSource);
}

interface ExportTextEntity {
	href?: string;
	text?: string;
	type?: string;
}

interface ExportMessage {
	date?: string;
	date_unixtime?: string;
	from?: string;
	id?: number;
	link_preview?: {
		description?: string;
		site?: string;
		site_name?: string;
		title?: string;
		url?: string;
	};
	text?: string | Array<string | ExportTextEntity>;
	text_entities?: ExportTextEntity[];
	type?: string;
}

export interface TelegramExport {
	id?: number | string;
	messages?: ExportMessage[];
	name?: string;
	type?: string;
}

function exportText(text: ExportMessage["text"]): string {
	if (typeof text === "string") {
		return text;
	}
	if (!Array.isArray(text)) {
		return "";
	}
	return text
		.map((part) => (typeof part === "string" ? part : (part.text ?? "")))
		.join("");
}

function entityUrls(entities: readonly ExportTextEntity[]): string[] {
	const urls: string[] = [];
	for (const entity of entities) {
		if (entity.type === "link" && entity.text) {
			urls.push(entity.text);
		} else if (entity.type === "text_link" && entity.href) {
			urls.push(entity.href);
		}
	}
	return urls;
}

function exportDate(message: ExportMessage): Date | null {
	const unix = Number(message.date_unixtime);
	if (Number.isFinite(unix) && unix > 0) {
		return new Date(unix * 1000);
	}
	if (message.date) {
		const parsed = new Date(message.date);
		return Number.isNaN(parsed.getTime()) ? null : parsed;
	}
	return null;
}

/**
 * Messages of a Telegram Desktop `result.json` export. URLs come from
 * `link` and `text_link` entities, the plain text and the link preview;
 * the preview's title, description and site become an embed. Service
 * messages and messages without a usable date are left out.
 */
export function parseTelegramExport(
	data: TelegramExport,
	channelName?: string
): SourceMessage[] {
	const channel = channelName || data.name || "telegram";
	const messages: SourceMessage[] = [];
	for (const message of data.messages ?? []) {
		if (message.type !== "message" || typeof message.id !== "number") {
			continue;
		}
		const date = exportDate(message);
		if (!date) {
			continue;
		}
		const entities: ExportTextEntity[] = [
			...(message.text_entities ?? []),
			...(Array.isArray(message.text)
				? message.text.filter(
						(part): part is ExportTextEntity => typeof part !== "string"
					)
				: []),
		];
		const preview = message.link_preview;
		const embeds: ShareEmbed[] = preview
			? [
					{
						title: preview.title,
						description: preview.description,
						siteName: preview.site ?? preview.site_name,
						url: preview.url,
					},
				]
			: [];
		const extraUrls = [
			...entityUrls(entities),
			...(preview?.url ? [preview.url] : []),
		];
		messages.push({
			kind: "telegram",
			id: String(message.id),
			channelName: channel,
			author: message.from,
			date,
			text: exportText(message.text),
			embeds,
			extraUrls,
		});
	}
	return messages;
}
