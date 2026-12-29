import {
	canonicalizeUrl,
	extractUrlsFromText,
	keepableUrls,
} from "./canonical-url.ts";
import { clipText } from "./clip-text.ts";

/**
 * Where a bulk row came from: a chat share, a GitHub star, a story of a
 * news feed ("feed"), a tool that passed the trending check ("trending",
 * see src/auto) or a link in a public post ("reference", see
 * src/references).
 */
export type ShareKind =
	| "discord"
	| "telegram"
	| "github"
	| "feed"
	| "reference"
	| "trending";

/**
 * Channel name of rows that come from the curator's GitHub stars. Older
 * rows of kind github (the one-at-a-time import) have no rawPayload, so
 * this name is what keeps the two apart.
 */
export const GITHUB_STARS_CHANNEL = "github-stars";

export interface ShareEmbed {
	description?: string;
	siteName?: string;
	title?: string;
	url?: string;
}

/** One message as the sources give it, before URLs are pulled out. */
export interface SourceMessage {
	author?: string;
	channelId?: string;
	channelName: string;
	date: Date;
	embeds: ShareEmbed[];
	/** URLs the source already extracted (embeds, entities, relay list). */
	extraUrls?: string[];
	id: string;
	kind: ShareKind;
	/**
	 * The one URL this message is about. When set, the text and embeds are
	 * not scanned for more URLs (a star's homepage must not become a second
	 * row).
	 */
	onlyUrl?: string;
	text: string;
}

/** What gets stored in RawSource.rawPayload for a bulk row. */
export interface SharePayload {
	author?: string;
	channelId?: string;
	channelName: string;
	embeds: ShareEmbed[];
	messageId: string;
	/** Every message that shared this URL, so reruns do not double count. */
	messageIds: string[];
	shares: number;
	text: string;
}

/** One canonical URL with the context of the earliest message that shared it. */
export interface UrlShare {
	kind: ShareKind;
	payload: SharePayload;
	sourceDate: Date;
	url: string;
}

const MAX_TEXT = 1500;
const MAX_EMBEDS = 3;
const MAX_EMBED_FIELD = 600;

export function cleanEmbed(embed: ShareEmbed): ShareEmbed | null {
	const cleaned: ShareEmbed = {};
	const title = clipText(embed.title, 300);
	const description = clipText(embed.description, MAX_EMBED_FIELD);
	const siteName = clipText(embed.siteName, 100);
	const url = embed.url ? (canonicalizeUrl(embed.url) ?? undefined) : undefined;
	if (title) {
		cleaned.title = title;
	}
	if (description) {
		cleaned.description = description;
	}
	if (siteName) {
		cleaned.siteName = siteName;
	}
	if (url) {
		cleaned.url = url;
	}
	return title || description ? cleaned : null;
}

/** Embeds that describe `url`, or every embed when none names a URL. */
function embedsFor(url: string, embeds: ShareEmbed[]): ShareEmbed[] {
	const matching = embeds.filter((embed) => embed.url === url);
	if (matching.length > 0) {
		return matching;
	}
	return embeds.filter((embed) => !embed.url);
}

function mergeEmbeds(a: ShareEmbed[], b: ShareEmbed[]): ShareEmbed[] {
	const merged = [...a];
	for (const embed of b) {
		const duplicate = merged.some(
			(existing) =>
				existing.title === embed.title &&
				existing.description === embed.description
		);
		if (!duplicate && merged.length < MAX_EMBEDS) {
			merged.push(embed);
		}
	}
	return merged;
}

/**
 * Groups messages by the canonical URLs they share. The earliest message
 * gives the context; later shares add their ids and missing embeds.
 */
export function collectShares(messages: readonly SourceMessage[]): UrlShare[] {
	const sorted = [...messages].sort(
		(a, b) => a.date.getTime() - b.date.getTime()
	);
	const byUrl = new Map<string, UrlShare>();
	for (const message of sorted) {
		const embeds = message.embeds
			.map(cleanEmbed)
			.filter((embed): embed is ShareEmbed => embed !== null);
		const urls = keepableUrls(
			message.onlyUrl
				? [message.onlyUrl]
				: [
						...extractUrlsFromText(message.text),
						...(message.extraUrls ?? []),
						...message.embeds.flatMap((embed) =>
							embed.url ? [embed.url] : []
						),
					]
		);
		for (const url of urls) {
			const existing = byUrl.get(`${message.kind} ${url}`);
			const ownEmbeds = embedsFor(url, embeds).slice(0, MAX_EMBEDS);
			if (existing) {
				if (!existing.payload.messageIds.includes(message.id)) {
					existing.payload.messageIds.push(message.id);
					existing.payload.shares = existing.payload.messageIds.length;
				}
				existing.payload.embeds = mergeEmbeds(
					existing.payload.embeds,
					ownEmbeds
				);
				continue;
			}
			byUrl.set(`${message.kind} ${url}`, {
				kind: message.kind,
				url,
				sourceDate: message.date,
				payload: {
					...(message.author ? { author: message.author } : {}),
					...(message.channelId ? { channelId: message.channelId } : {}),
					channelName: message.channelName,
					embeds: ownEmbeds,
					messageId: message.id,
					messageIds: [message.id],
					shares: 1,
					text: clipText(message.text, MAX_TEXT) ?? "",
				},
			});
		}
	}
	return [...byUrl.values()];
}

/**
 * Merges a newly collected share into the payload already stored on a row:
 * the earlier share keeps the context, message ids are unioned, so running
 * ingest twice changes nothing.
 */
export function mergePayload(
	stored: Partial<SharePayload> | undefined,
	storedDate: Date | undefined,
	incoming: UrlShare
): { payload: SharePayload; sourceDate: Date } {
	const incomingEarlier =
		!storedDate || incoming.sourceDate.getTime() < storedDate.getTime();
	const sourceDate = incomingEarlier ? incoming.sourceDate : storedDate;
	if (!stored?.messageId) {
		return { payload: incoming.payload, sourceDate };
	}
	const base = incomingEarlier ? incoming.payload : (stored as SharePayload);
	const other = incomingEarlier ? (stored as SharePayload) : incoming.payload;
	const messageIds = [
		...new Set([...(base.messageIds ?? []), ...(other.messageIds ?? [])]),
	];
	return {
		sourceDate,
		payload: {
			...base,
			embeds: mergeEmbeds(base.embeds ?? [], other.embeds ?? []),
			messageIds,
			shares: messageIds.length,
		},
	};
}
