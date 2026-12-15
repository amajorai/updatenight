import type {
	SocialDispatchRecord,
	SocialDispatchResultRecord,
} from "@updatenight/db/social-treg";
import { assertPublicHttpsUrl } from "../secret-box.ts";
import { TregApiError } from "./client.ts";
import { buildTregPostRequest, parseTregPostResponse } from "./platforms.ts";
import { resolveTregAuth, type TregServiceDeps } from "./service.ts";

const MAX_POST_COST_USD = 0.5;

export async function dispatchAdminSocialPost(
	deps: TregServiceDeps,
	actorId: string,
	input: {
		accountIds: string[];
		linkUrl?: string | null;
		mediaUrl?: string | null;
		text: string;
	}
): Promise<SocialDispatchRecord> {
	const [store, settings] = await Promise.all([deps.store(), deps.settings()]);
	const { auth, config } = await resolveTregAuth(store, settings);
	if (!auth.token) {
		throw new TregApiError(400, "Sign in to Treg before posting.");
	}
	const token = auth.token;
	const linkUrl = input.linkUrl?.trim()
		? assertPublicHttpsUrl(input.linkUrl).toString()
		: null;
	const mediaUrl = input.mediaUrl?.trim()
		? assertPublicHttpsUrl(input.mediaUrl).toString()
		: null;

	const idSet = new Set(input.accountIds);
	const targets = config.accounts.filter((a) => idSet.has(a.id));
	if (targets.length === 0) {
		throw new TregApiError(400, "Select at least one configured account.");
	}

	const client = deps.clientFor(auth.baseUrl);
	const results: SocialDispatchResultRecord[] = await Promise.all(
		targets.map(async (target): Promise<SocialDispatchResultRecord> => {
			const built = buildTregPostRequest({
				platform: target.platform,
				text: input.text,
				defaultSuffix: target.defaultSuffix,
				maxLength: target.maxLength,
				resourceRef: target.resourceRef,
				linkUrl,
				mediaUrl,
			});
			if (!built.ok) {
				return {
					accountId: target.id,
					platform: target.platform,
					label: target.label,
					status: "failed",
					externalId: null,
					externalUrl: null,
					error: built.error,
					costUsd: null,
					sentAt: new Date(),
				};
			}
			try {
				const first = await client.callTool({
					token,
					orgSlug: auth.orgSlug,
					endpointId: built.request.endpointId,
					body: built.request.body,
					maxCostUsd: MAX_POST_COST_USD,
				});
				if (!first.ok) {
					return {
						accountId: target.id,
						platform: target.platform,
						label: target.label,
						status: "failed",
						externalId: null,
						externalUrl: null,
						error: `Upstream returned HTTP ${first.status}`,
						costUsd: first.costUsd,
						sentAt: new Date(),
					};
				}

				let finalData = first.data;
				let totalCost = first.costUsd;

				// Instagram requires a second publish step once the container is ready.
				if (target.platform === "instagram") {
					const containerId = parseTregPostResponse(
						"instagram",
						target.handle,
						first.data
					).externalId;
					if (!containerId) {
						return {
							accountId: target.id,
							platform: target.platform,
							label: target.label,
							status: "failed",
							externalId: null,
							externalUrl: null,
							error: "Instagram did not return a media container ID.",
							costUsd: totalCost,
							sentAt: new Date(),
						};
					}
					const published = await client.callTool({
						token,
						orgSlug: auth.orgSlug,
						endpointId: "instagram.instagram.post.publish",
						body: {
							ig_user_id: target.resourceRef,
							creation_id: containerId,
						},
						maxCostUsd: MAX_POST_COST_USD,
					});
					if (!published.ok) {
						return {
							accountId: target.id,
							platform: target.platform,
							label: target.label,
							status: "failed",
							externalId: null,
							externalUrl: null,
							error: `Instagram publish returned HTTP ${published.status}`,
							costUsd: totalCost,
							sentAt: new Date(),
						};
					}
					finalData = published.data;
					if (published.costUsd !== null) {
						totalCost = (totalCost ?? 0) + published.costUsd;
					}
				}

				const parsed = parseTregPostResponse(
					target.platform,
					target.handle,
					finalData
				);
				return {
					accountId: target.id,
					platform: target.platform,
					label: target.label,
					status: "sent",
					externalId: parsed.externalId,
					externalUrl: parsed.externalUrl,
					error: null,
					costUsd: totalCost,
					sentAt: new Date(),
				};
			} catch (err) {
				return {
					accountId: target.id,
					platform: target.platform,
					label: target.label,
					status: "failed",
					externalId: null,
					externalUrl: null,
					error:
						err instanceof Error ? err.message : "Could not reach Treg.",
					costUsd: null,
					sentAt: new Date(),
				};
			}
		})
	);

	const dispatch = await store.recordDispatch({
		actorId,
		text: input.text.trim(),
		linkUrl,
		mediaUrl,
		results,
	});
	await store.logAudit(actorId, "admin_socials.post_dispatch", {
		dispatchId: dispatch.id,
		accounts: targets.length,
		sent: results.filter((r) => r.status === "sent").length,
	});
	return dispatch;
}

