import { randomUUID } from "node:crypto";
import type { TregSocialPlatform } from "@updatenight/db";
import type {
	SocialDispatchRecord,
	SocialTregStore,
	TregAccountTarget,
	TregConfigRecord,
} from "@updatenight/db/social-treg";
import {
	assertPublicHttpsUrl,
	decryptSecret,
	encryptSecret,
	maskSecret,
	resolveEncryptionSecret,
} from "../secret-box.ts";
import {
	createTregClient,
	DEFAULT_TREG_BASE_URL,
	TregApiError,
	type TregClient,
	type TregConnection,
	type TregOrg,
} from "./client.ts";
import {
	TREG_PLATFORM_META,
} from "./platforms.ts";

const PAIRING_TTL_MS = 10 * 60 * 1000;

interface PendingPairing {
	actorId: string;
	baseUrl: string;
	createdAt: number;
	loginId: string;
}

const pendingPairings = new Map<string, PendingPairing>();

function pruneExpiredPairings(now = Date.now()): void {
	for (const [key, entry] of pendingPairings) {
		if (now - entry.createdAt > PAIRING_TTL_MS) {
			pendingPairings.delete(key);
		}
	}
}

export interface TregRuntimeSettings {
	BETTER_AUTH_SECRET?: string;
	TREG_BASE_URL?: string;
	TREG_ORG_SLUG?: string;
	TREG_TOKEN?: string;
	TREG_TOKEN_ENCRYPTION_KEY?: string;
}

export interface ResolvedTregAuth {
	accountEmail: string | null;
	baseUrl: string;
	orgName: string | null;
	orgSlug: string | null;
	source: "db" | "env" | "none";
	token: string | null;
	tokenHint: string | null;
}

export interface AdminSocialsStatus {
	accountEmail: string | null;
	accounts: TregAccountTarget[];
	baseUrl: string;
	connected: boolean;
	connectedAt: string | null;
	connections: TregConnection[];
	connectionsError: string | null;
	dispatches: SocialDispatchRecord[];
	orgName: string | null;
	orgSlug: string | null;
	orgs: TregOrg[];
	tokenHint: string | null;
	tokenSource: "db" | "env" | "none";
}

export interface TregServiceDeps {
	clientFor(baseUrl?: string): TregClient;
	settings(): Promise<TregRuntimeSettings>;
	store(): Promise<SocialTregStore>;
}

export function emptyConfig(baseUrl = DEFAULT_TREG_BASE_URL): TregConfigRecord {
	return {
		baseUrl,
		encryptedToken: null,
		tokenHint: null,
		accountEmail: null,
		orgSlug: null,
		orgName: null,
		connectedBy: null,
		connectedAt: null,
		accounts: [],
	};
}

export async function resolveTregAuth(
	store: SocialTregStore,
	settings: TregRuntimeSettings
): Promise<{ auth: ResolvedTregAuth; config: TregConfigRecord }> {
	const fallbackBase = settings.TREG_BASE_URL?.trim() || DEFAULT_TREG_BASE_URL;
	const config = (await store.getConfig()) ?? emptyConfig(fallbackBase);
	const baseUrl = config.baseUrl || fallbackBase;

	if (config.encryptedToken) {
		const secret = resolveEncryptionSecret(settings);
		const token = decryptSecret(config.encryptedToken, secret);
		return {
			config,
			auth: {
				baseUrl,
				token,
				source: "db",
				tokenHint: config.tokenHint ?? maskSecret(token),
				accountEmail: config.accountEmail,
				orgSlug: config.orgSlug ?? settings.TREG_ORG_SLUG ?? null,
				orgName: config.orgName,
			},
		};
	}

	const envToken = settings.TREG_TOKEN?.trim() || "";
	if (envToken) {
		return {
			config,
			auth: {
				baseUrl,
				token: envToken,
				source: "env",
				tokenHint: maskSecret(envToken),
				accountEmail: config.accountEmail,
				orgSlug: config.orgSlug ?? settings.TREG_ORG_SLUG ?? null,
				orgName: config.orgName,
			},
		};
	}

	return {
		config,
		auth: {
			baseUrl,
			token: null,
			source: "none",
			tokenHint: null,
			accountEmail: null,
			orgSlug: config.orgSlug,
			orgName: config.orgName,
		},
	};
}

export async function getAdminSocialsStatus(
	deps: TregServiceDeps
): Promise<AdminSocialsStatus> {
	const [store, settings] = await Promise.all([deps.store(), deps.settings()]);
	const [{ auth, config }, dispatches] = await Promise.all([
		resolveTregAuth(store, settings),
		store.listDispatches(15),
	]);

	let orgs: TregOrg[] = [];
	let connections: TregConnection[] = [];
	let connectionsError: string | null = null;
	let orgSlug = auth.orgSlug;
	let orgName = auth.orgName;
	let accountEmail = auth.accountEmail;

	if (auth.token) {
		const client = deps.clientFor(auth.baseUrl);
		try {
			const [loadedOrgs, me] = await Promise.all([
				client.listOrgs(auth.token),
				accountEmail
					? Promise.resolve({ email: accountEmail })
					: client.getMe(auth.token),
			]);
			orgs = loadedOrgs;
			if (!accountEmail && me.email) {
				accountEmail = me.email;
			}
			if (!orgSlug && orgs.length > 0) {
				orgSlug = orgs[0]?.slug ?? null;
				orgName = orgs[0]?.name ?? null;
			}
			connections = await client.listConnections(auth.token, orgSlug);
		} catch (err) {
			connectionsError =
				err instanceof Error
					? err.message
					: "Could not reach Treg right now.";
		}
	}

	return {
		connected: Boolean(auth.token),
		tokenSource: auth.source,
		tokenHint: auth.tokenHint,
		accountEmail,
		baseUrl: auth.baseUrl,
		orgSlug,
		orgName,
		connectedAt: config.connectedAt ? config.connectedAt.toISOString() : null,
		orgs,
		connections,
		connectionsError,
		accounts: config.accounts,
		dispatches,
	};
}

export async function startAdminTregPairing(
	deps: TregServiceDeps,
	actorId: string,
	rawBaseUrl?: string
): Promise<{ code: string; loginId: string; url: string }> {
	pruneExpiredPairings();
	const settings = await deps.settings();
	const baseUrl = rawBaseUrl?.trim()
		? assertPublicHttpsUrl(rawBaseUrl).origin
		: settings.TREG_BASE_URL?.trim() || DEFAULT_TREG_BASE_URL;
	const client = deps.clientFor(baseUrl);
	const started = await client.startCliPairing();
	pendingPairings.set(started.loginId, {
		actorId,
		baseUrl,
		loginId: started.loginId,
		createdAt: Date.now(),
	});
	return started;
}

async function persistToken(
	deps: TregServiceDeps,
	input: {
		actorId: string;
		baseUrl: string;
		email?: string | null;
		orgSlug?: string | null;
		token: string;
	}
): Promise<{ accountEmail: string | null; orgSlug: string | null; orgs: TregOrg[] }> {
	const [store, settings] = await Promise.all([deps.store(), deps.settings()]);
	const client = deps.clientFor(input.baseUrl);
	const [orgs, me] = await Promise.all([
		client.listOrgs(input.token),
		input.email ? Promise.resolve({ email: input.email }) : client.getMe(input.token),
	]);
	const chosenOrg =
		(input.orgSlug ? orgs.find((o) => o.slug === input.orgSlug) : null) ??
		orgs[0] ??
		null;
	const existing = (await store.getConfig()) ?? emptyConfig(input.baseUrl);
	const secret = resolveEncryptionSecret(settings);
	await store.saveConfig({
		...existing,
		baseUrl: input.baseUrl,
		encryptedToken: encryptSecret(input.token, secret),
		tokenHint: maskSecret(input.token),
		accountEmail: me.email ?? input.email ?? null,
		orgSlug: chosenOrg?.slug ?? input.orgSlug ?? existing.orgSlug,
		orgName: chosenOrg?.name ?? existing.orgName,
		connectedBy: input.actorId,
		connectedAt: new Date(),
	});
	await store.logAudit(input.actorId, "admin_socials.treg_connect", {
		baseUrl: input.baseUrl,
		orgSlug: chosenOrg?.slug ?? null,
	});
	return {
		accountEmail: me.email ?? input.email ?? null,
		orgSlug: chosenOrg?.slug ?? null,
		orgs,
	};
}

export async function completeAdminTregPairing(
	deps: TregServiceDeps,
	actorId: string,
	loginId: string
): Promise<
	| { status: "expired" | "pending" }
	| { accountEmail: string | null; orgSlug: string | null; status: "approved" }
> {
	pruneExpiredPairings();
	const pending = pendingPairings.get(loginId);
	if (!pending || pending.actorId !== actorId) {
		return { status: "expired" };
	}
	const client = deps.clientFor(pending.baseUrl);
	const poll = await client.pollCliPairing(loginId);
	if (poll.status !== "approved" || !poll.token) {
		if (poll.status === "expired") {
			pendingPairings.delete(loginId);
		}
		return { status: poll.status === "expired" ? "expired" : "pending" };
	}
	pendingPairings.delete(loginId);
	const saved = await persistToken(deps, {
		actorId,
		baseUrl: pending.baseUrl,
		token: poll.token,
		email: poll.email ?? null,
	});
	return {
		status: "approved",
		accountEmail: saved.accountEmail,
		orgSlug: saved.orgSlug,
	};
}

export async function startAdminTregEmail(
	deps: TregServiceDeps,
	email: string,
	rawBaseUrl?: string
): Promise<{ sent: boolean }> {
	const settings = await deps.settings();
	const baseUrl = rawBaseUrl?.trim()
		? assertPublicHttpsUrl(rawBaseUrl).origin
		: settings.TREG_BASE_URL?.trim() || DEFAULT_TREG_BASE_URL;
	return deps.clientFor(baseUrl).startEmailLogin(email.trim());
}

export async function verifyAdminTregEmail(
	deps: TregServiceDeps,
	actorId: string,
	input: { baseUrl?: string; code: string; email: string }
): Promise<{ accountEmail: string | null; orgSlug: string | null }> {
	const settings = await deps.settings();
	const baseUrl = input.baseUrl?.trim()
		? assertPublicHttpsUrl(input.baseUrl).origin
		: settings.TREG_BASE_URL?.trim() || DEFAULT_TREG_BASE_URL;
	const verified = await deps
		.clientFor(baseUrl)
		.verifyEmailLogin(input.email.trim(), input.code.trim());
	const saved = await persistToken(deps, {
		actorId,
		baseUrl,
		token: verified.token,
		email: verified.email,
	});
	return { accountEmail: saved.accountEmail, orgSlug: saved.orgSlug };
}

export async function saveAdminTregToken(
	deps: TregServiceDeps,
	actorId: string,
	input: { baseUrl?: string; orgSlug?: string; token: string }
): Promise<{ accountEmail: string | null; orgSlug: string | null }> {
	const settings = await deps.settings();
	const baseUrl = input.baseUrl?.trim()
		? assertPublicHttpsUrl(input.baseUrl).origin
		: settings.TREG_BASE_URL?.trim() || DEFAULT_TREG_BASE_URL;
	const saved = await persistToken(deps, {
		actorId,
		baseUrl,
		token: input.token.trim(),
		orgSlug: input.orgSlug?.trim() || null,
	});
	return { accountEmail: saved.accountEmail, orgSlug: saved.orgSlug };
}

export async function selectAdminTregOrg(
	deps: TregServiceDeps,
	actorId: string,
	orgSlug: string,
	orgName?: string
): Promise<void> {
	const [store, settings] = await Promise.all([deps.store(), deps.settings()]);
	const existing =
		(await store.getConfig()) ??
		emptyConfig(settings.TREG_BASE_URL?.trim() || DEFAULT_TREG_BASE_URL);
	await store.saveConfig({
		...existing,
		orgSlug: orgSlug.trim(),
		orgName: orgName?.trim() || orgSlug.trim(),
	});
	await store.logAudit(actorId, "admin_socials.treg_org_select", {
		orgSlug: orgSlug.trim(),
	});
}

export async function disconnectAdminTreg(
	deps: TregServiceDeps,
	actorId: string
): Promise<void> {
	const store = await deps.store();
	const existing = await store.getConfig();
	if (!existing) {
		return;
	}
	await store.saveConfig({
		...existing,
		encryptedToken: null,
		tokenHint: null,
		accountEmail: null,
		connectedBy: null,
		connectedAt: null,
	});
	await store.logAudit(actorId, "admin_socials.treg_disconnect", {});
}

export async function startAdminSocialOAuth(
	deps: TregServiceDeps,
	platform: TregSocialPlatform,
	name?: string
): Promise<{ consentUrl: string; state: string }> {
	const [store, settings] = await Promise.all([deps.store(), deps.settings()]);
	const { auth } = await resolveTregAuth(store, settings);
	if (!auth.token) {
		throw new TregApiError(400, "Sign in to Treg before connecting accounts.");
	}
	const meta = TREG_PLATFORM_META[platform];
	return deps.clientFor(auth.baseUrl).startOAuthConnection({
		token: auth.token,
		orgSlug: auth.orgSlug,
		provider: platform,
		capability: meta.capability,
		name: name?.trim() || undefined,
	});
}

export async function upsertAdminSocialAccount(
	deps: TregServiceDeps,
	actorId: string,
	input: {
		defaultSuffix?: string;
		enabled?: boolean;
		handle?: string;
		id?: string;
		label: string;
		maxLength?: number;
		platform: TregSocialPlatform;
		resourceRef?: string;
		tregConnectionId?: number | null;
	}
): Promise<TregAccountTarget> {
	const [store, settings] = await Promise.all([deps.store(), deps.settings()]);
	const existing =
		(await store.getConfig()) ??
		emptyConfig(settings.TREG_BASE_URL?.trim() || DEFAULT_TREG_BASE_URL);
	const meta = TREG_PLATFORM_META[input.platform];
	const id = input.id?.trim() || `acc_${randomUUID().slice(0, 8)}`;
	const nextAccount: TregAccountTarget = {
		id,
		platform: input.platform,
		label: input.label.trim(),
		handle: input.handle?.trim() ?? "",
		tregConnectionId:
			typeof input.tregConnectionId === "number"
				? input.tregConnectionId
				: null,
		resourceRef: input.resourceRef?.trim() ?? "",
		enabled: input.enabled !== false,
		defaultSuffix: input.defaultSuffix?.trim() ?? "",
		maxLength: input.maxLength ?? meta.defaultMaxLength,
		updatedAt: new Date(),
	};
	const others = existing.accounts.filter((a) => a.id !== id);
	await store.saveConfig({
		...existing,
		accounts: [...others, nextAccount],
	});
	await store.logAudit(actorId, "admin_socials.account_save", {
		accountId: id,
		platform: input.platform,
	});
	return nextAccount;
}

export async function deleteAdminSocialAccount(
	deps: TregServiceDeps,
	actorId: string,
	accountId: string
): Promise<boolean> {
	const store = await deps.store();
	const existing = await store.getConfig();
	if (!existing) {
		return false;
	}
	const nextAccounts = existing.accounts.filter((a) => a.id !== accountId);
	if (nextAccounts.length === existing.accounts.length) {
		return false;
	}
	await store.saveConfig({ ...existing, accounts: nextAccounts });
	await store.logAudit(actorId, "admin_socials.account_delete", { accountId });
	return true;
}

export { dispatchAdminSocialPost } from "./dispatch.ts";

export function defaultTregServiceDeps(): TregServiceDeps {
	return {
		clientFor: (baseUrl) => createTregClient(baseUrl),
		async settings() {
			const { env } = await import("@updatenight/env/server");
			return {
				BETTER_AUTH_SECRET: env.BETTER_AUTH_SECRET,
				TREG_BASE_URL: env.TREG_BASE_URL,
				TREG_TOKEN: env.TREG_TOKEN,
				TREG_ORG_SLUG: env.TREG_ORG_SLUG,
				TREG_TOKEN_ENCRYPTION_KEY: env.TREG_TOKEN_ENCRYPTION_KEY,
			};
		},
		async store() {
			const { mongoSocialTregStore } = await import(
				"@updatenight/db/social-treg"
			);
			return mongoSocialTregStore();
		},
	};
}
