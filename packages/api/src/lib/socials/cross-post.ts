import type { ProSocialPlatform } from "@updatenight/db";
import type {
	CrossPostLogRecord,
	UserSocialAccountRecord,
	UserSocialsStore,
} from "@updatenight/db/user-socials";
import type { Tier } from "@updatenight/types";
import {
	assertPublicHttpsUrl,
	encryptSecret,
	resolveEncryptionSecret,
} from "../secret-box.ts";
import { TregApiError } from "../treg/client.ts";
import {
	TREG_PLATFORM_META,
} from "../treg/platforms.ts";
import {
	defaultTregServiceDeps,
	resolveTregAuth,
	type TregServiceDeps,
} from "../treg/service.ts";
import {
	BLUESKY_PDS_DEFAULT,
	createDirectSocialAdapter,
	DirectAuthError,
	type DirectSocialAdapter,
} from "./direct-adapter.ts";

export {
	createDirectSocialAdapter,
	type DirectPublishResult,
	type DirectSocialAdapter,
} from "./direct-adapter.ts";


export const PRO_TREG_PLATFORMS = ["x", "linkedin", "facebook"] as const;
export type ProTregPlatform = (typeof PRO_TREG_PLATFORMS)[number];

export const PRO_DIRECT_PLATFORMS = ["bluesky", "mastodon"] as const;
export type ProDirectPlatform = (typeof PRO_DIRECT_PLATFORMS)[number];

export interface PublicSocialAccount {
	autoCrossPost: boolean;
	connectionMode: "treg" | "direct";
	handle: string;
	id: string;
	includePostLink: boolean;
	instanceUrl: string | null;
	lastError: string | null;
	lastPostedAt: string | null;
	platform: ProSocialPlatform;
	resourceRef: string | null;
}

export interface ProSocialsOverview {
	accounts: PublicSocialAccount[];
	eligible: boolean;
	recentLogs: {
		createdAt: string;
		error: string | null;
		externalUrl: string | null;
		id: string;
		platform: ProSocialPlatform;
		postId: string;
		status: "sent" | "failed";
	}[];
	tier: Tier;
	tregManagedAuthAvailable: boolean;
}

export interface ProSocialsDeps {
	direct: DirectSocialAdapter;
	getTier(userId: string): Promise<Tier>;
	siteUrl(): Promise<string>;
	store(): Promise<UserSocialsStore>;
	treg: TregServiceDeps;
}

function rethrowDirectError(error: unknown): never {
	if (error instanceof DirectAuthError) {
		throw new ProSocialError(400, "invalid_credentials", error.message);
	}
	throw error;
}

export class ProSocialError extends Error {
	readonly reason: string;
	readonly status: number;
	constructor(status: number, reason: string, message: string) {
		super(message);
		this.name = "ProSocialError";
		this.status = status;
		this.reason = reason;
	}
}

export function isEligibleForProSocials(tier: Tier): boolean {
	return tier !== "free";
}

export function tregEndUserIdFor(userId: string): string {
	return `un_${userId.replace(/[^a-zA-Z0-9_-]/g, "")}`;
}

export function serializeAccount(
	row: UserSocialAccountRecord
): PublicSocialAccount {
	return {
		id: row.id,
		platform: row.platform,
		connectionMode: row.connectionMode,
		handle: row.handle,
		instanceUrl: row.instanceUrl,
		resourceRef: row.resourceRef,
		autoCrossPost: row.autoCrossPost,
		includePostLink: row.includePostLink,
		lastPostedAt: row.lastPostedAt ? row.lastPostedAt.toISOString() : null,
		lastError: row.lastError,
	};
}

function serializeLog(log: CrossPostLogRecord) {
	return {
		id: log.id,
		postId: log.postId,
		platform: log.platform,
		status: log.status,
		externalUrl: log.externalUrl,
		error: log.error,
		createdAt: log.createdAt.toISOString(),
	};
}

async function assertPro(deps: ProSocialsDeps, userId: string): Promise<Tier> {
	const tier = await deps.getTier(userId);
	if (!isEligibleForProSocials(tier)) {
		throw new ProSocialError(
			403,
			"pro_required",
			"Linking social accounts and automatic cross-posting require a Pro plan."
		);
	}
	return tier;
}

export async function getProSocialsOverview(
	deps: ProSocialsDeps,
	userId: string
): Promise<ProSocialsOverview> {
	const [tier, store, tregStore, tregSettings] = await Promise.all([
		deps.getTier(userId),
		deps.store(),
		deps.treg.store(),
		deps.treg.settings(),
	]);
	const { auth } = await resolveTregAuth(tregStore, tregSettings);
	const [accounts, logs] = await Promise.all([
		store.listByUser(userId),
		store.listLogs(userId, 15),
	]);
	return {
		tier,
		eligible: isEligibleForProSocials(tier),
		tregManagedAuthAvailable: Boolean(auth.token),
		accounts: accounts.map(serializeAccount),
		recentLogs: logs.map(serializeLog),
	};
}

export async function startProTregConnect(
	deps: ProSocialsDeps,
	userId: string,
	platform: ProTregPlatform,
	label?: string
): Promise<{ consentUrl: string }> {
	await assertPro(deps, userId);
	const [tregStore, tregSettings, siteUrl] = await Promise.all([
		deps.treg.store(),
		deps.treg.settings(),
		deps.siteUrl(),
	]);
	const { auth } = await resolveTregAuth(tregStore, tregSettings);
	if (!auth.token) {
		throw new ProSocialError(
			503,
			"treg_not_configured",
			"OAuth linking for this platform is not enabled on this server yet."
		);
	}
	const meta = TREG_PLATFORM_META[platform];
	const cleanSite = siteUrl.replace(/\/+$/, "");
	const returnUrl = `${cleanSite}/account?treg_connect=${encodeURIComponent(platform)}#pro-socials`;
	try {
		const started = await deps.treg
			.clientFor(auth.baseUrl)
			.startEndUserConnect({
				token: auth.token,
				orgSlug: auth.orgSlug,
				externalId: tregEndUserIdFor(userId),
				provider: platform,
				capability: meta.capability,
				returnUrl,
				label,
			});
		return { consentUrl: started.consentUrl };
	} catch (error) {
		if (error instanceof TregApiError) {
			throw new ProSocialError(
				error.status >= 500 ? 502 : 400,
				"treg_connect_failed",
				error.message
			);
		}
		throw error;
	}
}

export async function syncProTregAccounts(
	deps: ProSocialsDeps,
	userId: string
): Promise<PublicSocialAccount[]> {
	await assertPro(deps, userId);
	const [store, tregStore, tregSettings] = await Promise.all([
		deps.store(),
		deps.treg.store(),
		deps.treg.settings(),
	]);
	const { auth } = await resolveTregAuth(tregStore, tregSettings);
	if (!auth.token) {
		return (await store.listByUser(userId)).map(serializeAccount);
	}
	const existing = await store.listByUser(userId);
	const existingByPlatform = new Map(existing.map((a) => [a.platform, a]));
	const endUser = await deps.treg
		.clientFor(auth.baseUrl)
		.getEndUser(auth.token, auth.orgSlug, tregEndUserIdFor(userId));

	for (const conn of endUser.connections) {
		if (
			conn.provider !== "x" &&
			conn.provider !== "linkedin" &&
			conn.provider !== "facebook"
		) {
			continue;
		}
		const prev = existingByPlatform.get(conn.provider);
		await store.upsert({
			userId,
			platform: conn.provider,
			connectionMode: "treg",
			handle:
				conn.handle ??
				prev?.handle ??
				TREG_PLATFORM_META[conn.provider].label,
			instanceUrl: null,
			resourceRef: conn.resourceRef ?? prev?.resourceRef ?? null,
			encryptedSecret: null,
			autoCrossPost: prev ? prev.autoCrossPost : true,
			includePostLink: prev ? prev.includePostLink : true,
		});
	}
	return (await store.listByUser(userId)).map(serializeAccount);
}

export async function connectProDirectAccount(
	deps: ProSocialsDeps,
	userId: string,
	input:
		| {
				appPassword: string;
				identifier: string;
				pdsUrl?: string;
				platform: "bluesky";
		  }
		| {
				accessToken: string;
				instanceUrl: string;
				platform: "mastodon";
		  }
): Promise<PublicSocialAccount> {
	await assertPro(deps, userId);
	const [store, tregSettings] = await Promise.all([
		deps.store(),
		deps.treg.settings(),
	]);
	const secretKey = resolveEncryptionSecret(tregSettings);

	if (input.platform === "bluesky") {
		const pdsUrl = input.pdsUrl?.trim()
			? assertPublicHttpsUrl(input.pdsUrl).origin
			: BLUESKY_PDS_DEFAULT;
		const verified = await deps.direct
			.verifyBluesky({
				identifier: input.identifier,
				appPassword: input.appPassword,
				pdsUrl,
			})
			.catch(rethrowDirectError);
		const encryptedSecret = encryptSecret(
			JSON.stringify({
				identifier: verified.handle,
				appPassword: input.appPassword.trim(),
			}),
			secretKey
		);
		const saved = await store.upsert({
			userId,
			platform: "bluesky",
			connectionMode: "direct",
			handle: `@${verified.handle.replace(/^@+/, "")}`,
			instanceUrl: pdsUrl,
			resourceRef: verified.did,
			encryptedSecret,
			autoCrossPost: true,
			includePostLink: true,
		});
		return serializeAccount(saved);
	}

	const origin = assertPublicHttpsUrl(input.instanceUrl).origin;
	const verified = await deps.direct
		.verifyMastodon({
			instanceUrl: origin,
			accessToken: input.accessToken,
		})
		.catch(rethrowDirectError);
	const encryptedSecret = encryptSecret(
		JSON.stringify({ accessToken: input.accessToken.trim() }),
		secretKey
	);
	const saved = await store.upsert({
		userId,
		platform: "mastodon",
		connectionMode: "direct",
		handle: verified.handle,
		instanceUrl: origin,
		resourceRef: verified.userId,
		encryptedSecret,
		autoCrossPost: true,
		includePostLink: true,
	});
	return serializeAccount(saved);
}

export async function updateProSocialPreferences(
	deps: ProSocialsDeps,
	userId: string,
	platform: ProSocialPlatform,
	patch: {
		autoCrossPost?: boolean;
		includePostLink?: boolean;
		resourceRef?: string;
	}
): Promise<PublicSocialAccount> {
	await assertPro(deps, userId);
	const store = await deps.store();
	const current = (await store.listByUser(userId)).find(
		(a) => a.platform === platform
	);
	if (!current) {
		throw new ProSocialError(404, "not_found", "Social account not linked.");
	}
	const updated = await store.upsert({
		userId,
		platform,
		connectionMode: current.connectionMode,
		handle: current.handle,
		instanceUrl: current.instanceUrl,
		resourceRef:
			patch.resourceRef !== undefined
				? patch.resourceRef.trim() || null
				: current.resourceRef,
		encryptedSecret: current.encryptedSecret,
		autoCrossPost: patch.autoCrossPost ?? current.autoCrossPost,
		includePostLink: patch.includePostLink ?? current.includePostLink,
	});
	return serializeAccount(updated);
}

export async function disconnectProSocialAccount(
	deps: ProSocialsDeps,
	userId: string,
	platform: ProSocialPlatform
): Promise<boolean> {
	const store = await deps.store();
	const existing = (await store.listByUser(userId)).find(
		(a) => a.platform === platform
	);
	if (!existing) {
		return false;
	}
	if (existing.connectionMode === "treg") {
		const [tregStore, tregSettings] = await Promise.all([
			deps.treg.store(),
			deps.treg.settings(),
		]);
		const { auth } = await resolveTregAuth(tregStore, tregSettings);
		if (auth.token) {
			await deps.treg
				.clientFor(auth.baseUrl)
				.removeEndUserConnection(
					auth.token,
					auth.orgSlug,
					tregEndUserIdFor(userId),
					platform
				)
				.catch(() => undefined);
		}
	}
	return store.remove(userId, platform);
}

export { crossPostCommunityPost } from "./publish.ts";

export function defaultProSocialsDeps(): ProSocialsDeps {
	return {
		direct: createDirectSocialAdapter(),
		treg: defaultTregServiceDeps(),
		async getTier(userId) {
			const { getTier } = await import("@updatenight/billing");
			return getTier(userId);
		},
		async siteUrl() {
			const { serverSiteUrl } = await import("@updatenight/env/site");
			return serverSiteUrl();
		},
		async store() {
			const { mongoUserSocialsStore } = await import(
				"@updatenight/db/user-socials"
			);
			return mongoUserSocialsStore();
		},
	};
}
