import type { TregSocialPlatform } from "@updatenight/db";
import type { CrossPostLogRecord } from "@updatenight/db/user-socials";
import { decryptSecret, resolveEncryptionSecret } from "../secret-box.ts";
import {
	buildTregPostRequest,
	formatSocialText,
	parseTregPostResponse,
} from "../treg/platforms.ts";
import { resolveTregAuth } from "../treg/service.ts";
import {
	isEligibleForProSocials,
	type ProSocialsDeps,
	tregEndUserIdFor,
} from "./cross-post.ts";
import { BLUESKY_PDS_DEFAULT } from "./direct-adapter.ts";

const MAX_PRO_CROSSPOST_COST_USD = 0.25;

/**
 * Automatically cross-posts a newly published Update Night community post to
 * every linked social account with `autoCrossPost: true`. Server-side Pro tier
 * is re-checked on every publish so downgraded users never cross-post.
 */
export async function crossPostCommunityPost(
	deps: ProSocialsDeps,
	input: { body: string; postId: string; userId: string }
): Promise<CrossPostLogRecord[]> {
	const tier = await deps.getTier(input.userId);
	if (!isEligibleForProSocials(tier)) {
		return [];
	}
	const store = await deps.store();
	const targets = (await store.listByUser(input.userId)).filter(
		(a) => a.autoCrossPost
	);
	if (targets.length === 0) {
		return [];
	}

	const [siteUrl, tregStore, tregSettings] = await Promise.all([
		deps.siteUrl(),
		deps.treg.store(),
		deps.treg.settings(),
	]);
	const postUrl = `${siteUrl.replace(/\/+$/, "")}/posts/${encodeURIComponent(input.postId)}`;
	const { auth: tregAuth } = await resolveTregAuth(tregStore, tregSettings);
	const secretKey = resolveEncryptionSecret(tregSettings);

	return Promise.all(
		targets.map(async (account): Promise<CrossPostLogRecord> => {
			const linkUrl = account.includePostLink ? postUrl : null;
			try {
				let externalId: string | null = null;
				let externalUrl: string | null = null;

				if (account.connectionMode === "direct") {
					if (!account.encryptedSecret) {
						throw new Error("Missing saved credentials for this account.");
					}
					const creds = JSON.parse(
						decryptSecret(account.encryptedSecret, secretKey)
					) as Record<string, string>;

					if (account.platform === "bluesky") {
						const text = formatSocialText(input.body, {
							maxLength: 300,
							linkUrl,
						});
						const sent = await deps.direct.publishBluesky({
							identifier: creds.identifier ?? account.handle,
							appPassword: creds.appPassword ?? "",
							pdsUrl: account.instanceUrl ?? BLUESKY_PDS_DEFAULT,
							text,
						});
						externalId = sent.externalId;
						externalUrl = sent.externalUrl;
					} else if (account.platform === "mastodon") {
						const text = formatSocialText(input.body, {
							maxLength: 500,
							linkUrl,
						});
						const sent = await deps.direct.publishMastodon({
							instanceUrl: account.instanceUrl ?? "",
							accessToken: creds.accessToken ?? "",
							text,
						});
						externalId = sent.externalId;
						externalUrl = sent.externalUrl;
					}
				} else {
					if (!tregAuth.token) {
						throw new Error("Treg gateway is not connected on this server.");
					}
					const built = buildTregPostRequest({
						platform: account.platform as TregSocialPlatform,
						text: input.body,
						linkUrl,
						resourceRef: account.resourceRef,
					});
					if (!built.ok) {
						throw new Error(built.error);
					}
					const res = await deps.treg
						.clientFor(tregAuth.baseUrl)
						.callTool({
							token: tregAuth.token,
							orgSlug: tregAuth.orgSlug,
							endUserId: tregEndUserIdFor(input.userId),
							endpointId: built.request.endpointId,
							body: built.request.body,
							maxCostUsd: MAX_PRO_CROSSPOST_COST_USD,
						});
					if (!res.ok) {
						throw new Error(`Upstream returned HTTP ${res.status}`);
					}
					const parsed = parseTregPostResponse(
						account.platform as TregSocialPlatform,
						account.handle,
						res.data
					);
					externalId = parsed.externalId;
					externalUrl = parsed.externalUrl;
				}

				await store.updateDeliveryState(input.userId, account.platform, {
					lastError: null,
					lastPostedAt: new Date(),
				});
				return store.recordLog({
					userId: input.userId,
					postId: input.postId,
					platform: account.platform,
					status: "sent",
					externalId,
					externalUrl,
					error: null,
				});
			} catch (error) {
				const message =
					error instanceof Error ? error.message : "Cross-post failed.";
				await store.updateDeliveryState(input.userId, account.platform, {
					lastError: message,
				});
				return store.recordLog({
					userId: input.userId,
					postId: input.postId,
					platform: account.platform,
					status: "failed",
					externalId: null,
					externalUrl: null,
					error: message,
				});
			}
		})
	);
}

