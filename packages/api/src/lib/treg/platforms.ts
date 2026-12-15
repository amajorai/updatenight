import type { TregSocialPlatform } from "@updatenight/db";

export interface TregPlatformMeta {
	capability: string;
	defaultMaxLength: number;
	label: string;
	platform: TregSocialPlatform;
	requiresMediaUrl: boolean;
	requiresResourceRef: boolean;
	resourceRefLabel: string;
	resourceRefPlaceholder: string;
}

export const TREG_PLATFORM_META: Record<TregSocialPlatform, TregPlatformMeta> = {
	x: {
		platform: "x",
		label: "X (Twitter)",
		capability: "write",
		defaultMaxLength: 280,
		requiresResourceRef: false,
		requiresMediaUrl: false,
		resourceRefLabel: "Account handle (optional)",
		resourceRefPlaceholder: "@updatenight",
	},
	linkedin: {
		platform: "linkedin",
		label: "LinkedIn",
		capability: "write",
		defaultMaxLength: 3000,
		requiresResourceRef: true,
		requiresMediaUrl: false,
		resourceRefLabel: "Author URN",
		resourceRefPlaceholder: "urn:li:person:... or urn:li:organization:...",
	},
	facebook: {
		platform: "facebook",
		label: "Facebook Pages",
		capability: "post",
		defaultMaxLength: 2000,
		requiresResourceRef: true,
		requiresMediaUrl: false,
		resourceRefLabel: "Facebook Page ID",
		resourceRefPlaceholder: "123456789012345",
	},
	instagram: {
		platform: "instagram",
		label: "Instagram",
		capability: "post",
		defaultMaxLength: 2200,
		requiresResourceRef: true,
		requiresMediaUrl: true,
		resourceRefLabel: "Instagram Business User ID",
		resourceRefPlaceholder: "17841400000000000",
	},
	postiz: {
		platform: "postiz",
		label: "Postiz",
		capability: "write",
		defaultMaxLength: 1000,
		requiresResourceRef: true,
		requiresMediaUrl: false,
		resourceRefLabel: "Postiz integration ID",
		resourceRefPlaceholder: "cm...",
	},
};

export function formatSocialText(
	rawText: string,
	options: {
		linkUrl?: string | null;
		maxLength: number;
		suffix?: string | null;
	}
): string {
	const cleanBody = rawText.trim();
	const suffix = options.suffix?.trim() ?? "";
	const link = options.linkUrl?.trim() ?? "";
	const tailParts = [suffix, link].filter(Boolean);
	const tail = tailParts.length > 0 ? `

${tailParts.join("
")}` : "";
	const maxLen = Math.max(40, options.maxLength);

	if (cleanBody.length + tail.length <= maxLen) {
		return `${cleanBody}${tail}`.trim();
	}
	const budget = maxLen - tail.length;
	if (budget <= 10) {
		return `${cleanBody.slice(0, maxLen - 1).trimEnd()}…`;
	}
	return `${cleanBody.slice(0, budget - 1).trimEnd()}…${tail}`;
}

export interface BuiltTregPostRequest {
	body: Record<string, unknown>;
	endpointId: string;
}

export function buildTregPostRequest(input: {
	defaultSuffix?: string;
	linkUrl?: string | null;
	maxLength?: number;
	mediaUrl?: string | null;
	platform: TregSocialPlatform;
	resourceRef?: string | null;
	text: string;
}):
	| { ok: true; request: BuiltTregPostRequest }
	| { error: string; ok: false } {
	const meta = TREG_PLATFORM_META[input.platform];
	const resourceRef = input.resourceRef?.trim() ?? "";
	if (meta.requiresResourceRef && !resourceRef) {
		return {
			ok: false,
			error: `${meta.label} requires ${meta.resourceRefLabel}. Configure it on the account first.`,
		};
	}
	const mediaUrl = input.mediaUrl?.trim() ?? "";
	if (meta.requiresMediaUrl && !mediaUrl) {
		return {
			ok: false,
			error: `${meta.label} requires a public image URL to publish.`,
		};
	}

	const formatted = formatSocialText(input.text, {
		maxLength: input.maxLength ?? meta.defaultMaxLength,
		suffix: input.defaultSuffix,
		linkUrl: input.platform === "facebook" ? null : input.linkUrl,
	});

	switch (input.platform) {
		case "x":
			return {
				ok: true,
				request: {
					endpointId: "x.x.post.create",
					body: { text: formatted },
				},
			};
		case "linkedin":
			return {
				ok: true,
				request: {
					endpointId: "linkedin.linkedin.user.post.create",
					body: {
						author: resourceRef,
						commentary: formatted,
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
				request: {
					endpointId: "facebook.facebook.page.post.create",
					body: {
						page_id: resourceRef,
						message: formatted,
						...(input.linkUrl?.trim() ? { link: input.linkUrl.trim() } : {}),
					},
				},
			};
		case "instagram":
			return {
				ok: true,
				request: {
					endpointId: "instagram.instagram.media.container.create",
					body: {
						ig_user_id: resourceRef,
						image_url: mediaUrl,
						caption: formatted,
					},
				},
			};
		case "postiz":
			return {
				ok: true,
				request: {
					endpointId: "postiz.postiz.post.create",
					body: {
						type: "now",
						shortLink: false,
						posts: [
							{
								integration: { id: resourceRef },
								value: [{ content: formatted }],
							},
						],
					},
				},
			};
	}
}

function asObj(value: unknown): Record<string, unknown> {
	return value && typeof value === "object" && !Array.isArray(value)
		? (value as Record<string, unknown>)
		: {};
}

export function parseTregPostResponse(
	platform: TregSocialPlatform,
	handle: string,
	raw: unknown
): { externalId: string | null; externalUrl: string | null } {
	const obj = asObj(raw);
	const nested = asObj(obj.data);
	const id =
		(typeof nested.id === "string" && nested.id) ||
		(typeof obj.id === "string" && obj.id) ||
		(typeof obj.post_id === "string" && obj.post_id) ||
		null;

	if (!id) {
		return { externalId: null, externalUrl: null };
	}
	const cleanHandle = handle.replace(/^@+/, "").trim();
	if (platform === "x" && cleanHandle) {
		return {
			externalId: id,
			externalUrl: `https://x.com/${encodeURIComponent(cleanHandle)}/status/${encodeURIComponent(id)}`,
		};
	}
	if (platform === "linkedin") {
		return {
			externalId: id,
			externalUrl: `https://www.linkedin.com/feed/update/${encodeURIComponent(id)}/`,
		};
	}
	return { externalId: id, externalUrl: null };
}
