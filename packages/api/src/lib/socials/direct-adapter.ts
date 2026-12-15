import { assertPublicHttpsUrl } from "../secret-box.ts";

const REQUEST_TIMEOUT_MS = 12_000;
export const BLUESKY_PDS_DEFAULT = "https://bsky.social";

export class DirectAuthError extends Error {
	constructor(message: string) {
		super(message);
		this.name = "DirectAuthError";
	}
}

export interface DirectPublishResult {
	externalId: string | null;
	externalUrl: string | null;
}

export interface DirectSocialAdapter {
	publishBluesky(input: {
		appPassword: string;
		identifier: string;
		pdsUrl: string;
		text: string;
	}): Promise<DirectPublishResult>;
	publishMastodon(input: {
		accessToken: string;
		instanceUrl: string;
		text: string;
	}): Promise<DirectPublishResult>;
	verifyBluesky(input: {
		appPassword: string;
		identifier: string;
		pdsUrl: string;
	}): Promise<{ did: string; handle: string }>;
	verifyMastodon(input: {
		accessToken: string;
		instanceUrl: string;
	}): Promise<{ handle: string; userId: string }>;
}


export function createDirectSocialAdapter(
	fetchImpl: typeof fetch = fetch
): DirectSocialAdapter {
	return {
		async verifyBluesky({ identifier, appPassword, pdsUrl }) {
			const origin = assertPublicHttpsUrl(pdsUrl || BLUESKY_PDS_DEFAULT).origin;
			const res = await fetchImpl(
				`${origin}/xrpc/com.atproto.server.createSession`,
				{
					method: "POST",
					headers: { "Content-Type": "application/json" },
					body: JSON.stringify({
						identifier: identifier.trim(),
						password: appPassword.trim(),
					}),
					signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
				}
			);
			const data = (await res.json().catch(() => null)) as {
				did?: string;
				handle?: string;
				message?: string;
			} | null;
			if (!res.ok || !data?.did || !data.handle) {
				throw new DirectAuthError(
					data?.message ?? "Bluesky rejected that handle or app password."
				);
			}
			return { did: data.did, handle: data.handle };
		},

		async publishBluesky({ identifier, appPassword, pdsUrl, text }) {
			const origin = assertPublicHttpsUrl(pdsUrl || BLUESKY_PDS_DEFAULT).origin;
			const sessionRes = await fetchImpl(
				`${origin}/xrpc/com.atproto.server.createSession`,
				{
					method: "POST",
					headers: { "Content-Type": "application/json" },
					body: JSON.stringify({
						identifier: identifier.trim(),
						password: appPassword.trim(),
					}),
					signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
				}
			);
			const session = (await sessionRes.json().catch(() => null)) as {
				accessJwt?: string;
				did?: string;
				handle?: string;
				message?: string;
			} | null;
			if (!sessionRes.ok || !session?.accessJwt || !session.did) {
				throw new Error(session?.message ?? "Bluesky authentication failed.");
			}
			const postRes = await fetchImpl(
				`${origin}/xrpc/com.atproto.repo.createRecord`,
				{
					method: "POST",
					headers: {
						Authorization: `Bearer ${session.accessJwt}`,
						"Content-Type": "application/json",
					},
					body: JSON.stringify({
						repo: session.did,
						collection: "app.bsky.feed.post",
						record: {
							$type: "app.bsky.feed.post",
							text,
							createdAt: new Date().toISOString(),
						},
					}),
					signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
				}
			);
			const created = (await postRes.json().catch(() => null)) as {
				message?: string;
				uri?: string;
			} | null;
			if (!postRes.ok || !created?.uri) {
				throw new Error(created?.message ?? "Bluesky could not publish post.");
			}
			const rkey = created.uri.split("/").pop() ?? "";
			const handle = session.handle ?? identifier;
			return {
				externalId: created.uri,
				externalUrl: rkey
					? `https://bsky.app/profile/${encodeURIComponent(handle)}/post/${encodeURIComponent(rkey)}`
					: null,
			};
		},

		async verifyMastodon({ instanceUrl, accessToken }) {
			const origin = assertPublicHttpsUrl(instanceUrl).origin;
			const res = await fetchImpl(
				`${origin}/api/v1/accounts/verify_credentials`,
				{
					method: "GET",
					headers: {
						Accept: "application/json",
						Authorization: `Bearer ${accessToken.trim()}`,
					},
					signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
				}
			);
			const data = (await res.json().catch(() => null)) as {
				acct?: string;
				error?: string;
				id?: string;
				username?: string;
			} | null;
			if (!res.ok || !data?.id) {
				throw new DirectAuthError(
					data?.error ?? "Mastodon rejected that access token."
				);
			}
			const host = new URL(origin).hostname;
			const user = data.username ?? data.acct ?? "member";
			return {
				userId: data.id,
				handle: `@${user}@${host}`,
			};
		},

		async publishMastodon({ instanceUrl, accessToken, text }) {
			const origin = assertPublicHttpsUrl(instanceUrl).origin;
			const res = await fetchImpl(`${origin}/api/v1/statuses`, {
				method: "POST",
				headers: {
					Accept: "application/json",
					Authorization: `Bearer ${accessToken.trim()}`,
					"Content-Type": "application/json",
				},
				body: JSON.stringify({ status: text, visibility: "public" }),
				signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
			});
			const data = (await res.json().catch(() => null)) as {
				error?: string;
				id?: string;
				url?: string;
			} | null;
			if (!res.ok || !data?.id) {
				throw new Error(data?.error ?? "Mastodon could not publish post.");
			}
			return {
				externalId: data.id,
				externalUrl: data.url ?? null,
			};
		},
	};
}

