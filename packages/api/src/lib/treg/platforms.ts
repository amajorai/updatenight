// How a post is sent to each network through Treg: the catalog call, its
// query and body, and how the post's id and link are read from the answer.
// Checked against Treg's catalog (treg.to/catalog) for each endpoint.

import type { TregSocialPlatform } from "@updatenight/db/social-treg";
import { asRecord, stringField } from "./types.ts";

export interface TregPlatformMeta {
	/** The Treg capability a link needs to post (OAuth scopes on Treg). */
	capability: string;
	defaultMaxLength: number;
	label: string;
	requiresMediaUrl: boolean;
	requiresResourceRef: boolean;
	resourceRefLabel: string;
}

export const TREG_PLATFORM_META: Record<TregSocialPlatform, TregPlatformMeta> =
	{
		x: {
			label: "X",
			capability: "write",
			defaultMaxLength: 280,
			requiresResourceRef: false,
			requiresMediaUrl: false,
			resourceRefLabel: "account handle",
		},
		linkedin: {
			label: "LinkedIn",
			capability: "write",
			defaultMaxLength: 3000,
			requiresResourceRef: true,
			requiresMediaUrl: false,
			resourceRefLabel: "author URN",
		},
		facebook: {
			label: "Facebook Page",
			capability: "post",
			defaultMaxLength: 2000,
			requiresResourceRef: true,
			requiresMediaUrl: false,
			resourceRefLabel: "Page ID",
		},
		instagram: {
			label: "Instagram",
			capability: "post",
			defaultMaxLength: 2200,
			requiresResourceRef: true,
			requiresMediaUrl: true,
			resourceRefLabel: "Instagram business account ID",
		},
		postiz: {
			label: "Postiz",
			capability: "write",
			defaultMaxLength: 1000,
			requiresResourceRef: true,
			requiresMediaUrl: false,
			resourceRefLabel: "Postiz integration ID",
		},
	};

/** LinkedIn's API version header; LinkedIn retires each about a year later. */
export const LINKEDIN_VERSION = "202610";
const MIN_LENGTH = 40;

/** The post text, then the account's suffix and the link, cut to fit. */
export function formatSocialText(
	rawText: string,
	options: {
		linkUrl?: string | null;
		maxLength: number;
		suffix?: string | null;
	}
): string {
	const body = rawText.trim();
	const tailParts = [options.suffix?.trim(), options.linkUrl?.trim()].filter(
		(part): part is string => Boolean(part)
	);
	const tail = tailParts.length > 0 ? `\n\n${tailParts.join("\n")}` : "";
	const maxLength = Math.max(MIN_LENGTH, options.maxLength);
	if (body.length + tail.length <= maxLength) {
		return `${body}${tail}`.trim();
	}
	const budget = maxLength - tail.length;
	if (budget <= 10) {
		return `${body.slice(0, maxLength - 1).trimEnd()}…`;
	}
	return `${body.slice(0, budget - 1).trimEnd()}…${tail}`;
}

const LINKEDIN_RESERVED = /[\\()[\]{}<>@|~*_]/g;

/** LinkedIn reads ( ) [ ] { } < > @ | ~ * _ as markup unless escaped. */
export function escapeLinkedInText(text: string): string {
	return text.replace(LINKEDIN_RESERVED, (char) => `\\${char}`);
}

export interface TregPostCall {
	body?: Record<string, unknown>;
	endpointId: string;
	headers?: Record<string, string>;
	method: "GET" | "POST";
	query?: Record<string, string>;
}

export interface PostInput {
	defaultSuffix?: string;
	linkUrl?: string | null;
	maxLength?: number;
	mediaUrl?: string | null;
	platform: TregSocialPlatform;
	/** The Postiz channel type (its `identifier`), looked up before posting. */
	postizChannelType?: string | null;
	resourceRef?: string | null;
	text: string;
}

export type BuiltPostCall =
	| { call: TregPostCall; ok: true }
	| { error: string; ok: false };

function missing(input: PostInput): string | null {
	const meta = TREG_PLATFORM_META[input.platform];
	if (meta.requiresResourceRef && !input.resourceRef?.trim()) {
		return `Add the ${meta.resourceRefLabel} to this account first.`;
	}
	if (meta.requiresMediaUrl && !input.mediaUrl?.trim()) {
		return `${meta.label} needs a public image link.`;
	}
	if (input.platform === "postiz" && !input.postizChannelType) {
		return "Postiz did not list that integration.";
	}
	return null;
}

/** The Treg call that publishes the post (for Instagram, the first step). */
export function buildPostCall(input: PostInput): BuiltPostCall {
	const problem = missing(input);
	if (problem) {
		return { ok: false, error: problem };
	}
	const meta = TREG_PLATFORM_META[input.platform];
	const ref = input.resourceRef?.trim() ?? "";
	const link = input.linkUrl?.trim() || null;
	const text = formatSocialText(input.text, {
		maxLength: input.maxLength ?? meta.defaultMaxLength,
		suffix: input.defaultSuffix,
		// Facebook shows the link as a preview card instead.
		linkUrl: input.platform === "facebook" ? null : link,
	});
	switch (input.platform) {
		case "x":
			return {
				ok: true,
				call: { endpointId: "x.x.post.create", method: "POST", body: { text } },
			};
		case "linkedin":
			return {
				ok: true,
				call: {
					endpointId: "linkedin.linkedin.user.post.create",
					method: "POST",
					headers: {
						"LinkedIn-Version": LINKEDIN_VERSION,
						"X-Restli-Protocol-Version": "2.0.0",
					},
					body: {
						author: ref,
						commentary: escapeLinkedInText(text),
						visibility: "PUBLIC",
						distribution: {
							feedDistribution: "MAIN_FEED",
							targetEntities: [],
							thirdPartyDistributionChannels: [],
						},
						lifecycleState: "PUBLISHED",
					},
				},
			};
		case "facebook":
			return {
				ok: true,
				call: {
					endpointId: "facebook.facebook.page.post.create",
					method: "POST",
					query: { page_id: ref },
					body: { message: text, ...(link ? { link } : {}) },
				},
			};
		case "instagram":
			return {
				ok: true,
				call: {
					endpointId: "instagram.instagram.media.container.create",
					method: "POST",
					query: {
						ig_user_id: ref,
						image_url: input.mediaUrl?.trim() ?? "",
						caption: text,
					},
				},
			};
		case "postiz":
			return {
				ok: true,
				call: {
					endpointId: "postiz.postiz.post.create",
					method: "POST",
					body: {
						type: "now",
						date: new Date().toISOString(),
						shortLink: false,
						tags: [],
						posts: [
							{
								integration: { id: ref },
								value: [{ content: text, image: [] }],
								settings: { __type: input.postizChannelType },
							},
						],
					},
				},
			};
		default:
			return { ok: false, error: "That network is not supported." };
	}
}

/** The second Instagram step: publish the container made by the first. */
export function instagramPublishCall(
	igUserId: string,
	containerId: string
): TregPostCall {
	return {
		endpointId: "instagram.instagram.post.publish",
		method: "POST",
		query: { ig_user_id: igUserId, creation_id: containerId },
	};
}

/** The Treg call that lists the Postiz channels, to find a channel's type. */
export const POSTIZ_CHANNELS_CALL: TregPostCall = {
	endpointId: "postiz.postiz.channels.list",
	method: "GET",
};

/** The type (`identifier`) of the Postiz channel `integrationId`, if listed. */
export function postizChannelType(
	data: unknown,
	integrationId: string
): string | null {
	const list = Array.isArray(data)
		? data
		: (asRecord(data).integrations as unknown[] | undefined);
	for (const item of Array.isArray(list) ? list : []) {
		const row = asRecord(item);
		if (stringField(row, "id") === integrationId) {
			return stringField(row, "identifier", "providerIdentifier") || null;
		}
	}
	return null;
}

const LINKEDIN_URN = /^urn:li:[A-Za-z]+:[A-Za-z0-9_-]+$/;
const LEADING_AT = /^@+/;

function firstId(data: unknown): string {
	if (Array.isArray(data)) {
		return firstId(data[0]);
	}
	const obj = asRecord(data);
	return (
		stringField(asRecord(obj.data), "id") ||
		stringField(obj, "id", "postId", "post_id")
	);
}

/** The id the network gave the post and, when it can be built, its link. */
export function postResultFrom(
	platform: TregSocialPlatform,
	handle: string,
	result: { data: unknown; headers: Headers }
): { externalId: string | null; externalUrl: string | null } {
	const id =
		platform === "linkedin"
			? (result.headers.get("x-restli-id") ?? "").trim() || firstId(result.data)
			: firstId(result.data);
	if (!id) {
		return { externalId: null, externalUrl: null };
	}
	const cleanHandle = handle.replace(LEADING_AT, "").trim();
	switch (platform) {
		case "x":
			return {
				externalId: id,
				externalUrl: `https://x.com/${encodeURIComponent(cleanHandle || "i")}/status/${encodeURIComponent(id)}`,
			};
		case "linkedin":
			return {
				externalId: id,
				externalUrl: LINKEDIN_URN.test(id)
					? `https://www.linkedin.com/feed/update/${id}/`
					: null,
			};
		case "facebook":
			return {
				externalId: id,
				externalUrl: `https://www.facebook.com/${encodeURIComponent(id)}`,
			};
		default:
			return { externalId: id, externalUrl: null };
	}
}
