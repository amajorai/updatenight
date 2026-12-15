// The Treg sign-in of the admin Socials page: the server settings it reads,
// the switch, and the three ways to sign in (approve on Treg's site, a code
// by email, or a pasted key). The key is stored sealed with
// TREG_TOKEN_ENCRYPTION_KEY and never sent back to the browser.

import type {
	SocialTregStore,
	TregConfigRecord,
} from "@updatenight/db/social-treg";
import {
	MIN_SECRET_KEY_LENGTH,
	maskSecret,
	openSecret,
	sealSecret,
} from "../secret-box.ts";
import {
	createTregClient,
	TregApiError,
	type TregClient,
	type TregOrg,
	tregBaseUrl,
} from "./client.ts";

export interface TregSettings {
	TREG_BASE_URL?: string;
	TREG_ORG_SLUG?: string;
	TREG_TOKEN?: string;
	TREG_TOKEN_ENCRYPTION_KEY?: string;
}

export interface TregServiceDeps {
	clientFor(baseUrl: string): TregClient;
	settings(): Promise<TregSettings>;
	store(): Promise<SocialTregStore>;
}

export interface ResolvedTregAuth {
	accountEmail: string | null;
	baseUrl: string;
	orgName: string | null;
	orgSlug: string | null;
	/** Why a saved sign-in cannot be used, when it cannot. */
	problem: string | null;
	source: "db" | "env" | "none";
	token: string | null;
	tokenHint: string | null;
}

/** The API side of the feature is on only with a usable encryption key. */
export function socialsSwitchOn(settings: TregSettings): boolean {
	return (
		(settings.TREG_TOKEN_ENCRYPTION_KEY?.trim().length ?? 0) >=
		MIN_SECRET_KEY_LENGTH
	);
}

function encryptionKey(settings: TregSettings): string {
	if (!socialsSwitchOn(settings)) {
		throw new TregApiError(503, "Socials is off on this server.");
	}
	return (settings.TREG_TOKEN_ENCRYPTION_KEY as string).trim();
}

export function emptyConfig(baseUrl: string): TregConfigRecord {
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

export async function loadConfig(
	store: SocialTregStore,
	settings: TregSettings
): Promise<TregConfigRecord> {
	return (
		(await store.getConfig()) ??
		emptyConfig(tregBaseUrl(settings.TREG_BASE_URL))
	);
}

/** The Treg key to use: the saved sign-in first, then TREG_TOKEN. */
export async function resolveTregAuth(
	store: SocialTregStore,
	settings: TregSettings
): Promise<{ auth: ResolvedTregAuth; config: TregConfigRecord }> {
	const baseUrl = tregBaseUrl(settings.TREG_BASE_URL);
	const config = await loadConfig(store, settings);
	const orgSlug = config.orgSlug ?? (settings.TREG_ORG_SLUG?.trim() || null);
	const base = {
		baseUrl,
		accountEmail: config.accountEmail,
		orgSlug,
		orgName: config.orgName,
		problem: null,
	};
	if (config.encryptedToken) {
		try {
			const token = openSecret(config.encryptedToken, encryptionKey(settings));
			return {
				config,
				auth: {
					...base,
					token,
					source: "db",
					tokenHint: config.tokenHint ?? maskSecret(token),
				},
			};
		} catch {
			return {
				config,
				auth: {
					...base,
					token: null,
					source: "none",
					tokenHint: null,
					problem:
						"The saved Treg sign-in does not open with this server's key. Sign in again.",
				},
			};
		}
	}
	const envToken = settings.TREG_TOKEN?.trim();
	if (envToken) {
		return {
			config,
			auth: {
				...base,
				token: envToken,
				source: "env",
				tokenHint: maskSecret(envToken),
			},
		};
	}
	return {
		config,
		auth: { ...base, token: null, source: "none", tokenHint: null },
	};
}

const PAIRING_TTL_MS = 10 * 60 * 1000;
const MAX_PAIRINGS = 50;

interface PendingPairing {
	actorId: string;
	createdAt: number;
}

const pendingPairings = new Map<string, PendingPairing>();

function prunePairings(now: number): void {
	for (const [loginId, entry] of pendingPairings) {
		if (now - entry.createdAt > PAIRING_TTL_MS) {
			pendingPairings.delete(loginId);
		}
	}
	while (pendingPairings.size >= MAX_PAIRINGS) {
		const oldest = pendingPairings.keys().next().value;
		if (oldest === undefined) {
			break;
		}
		pendingPairings.delete(oldest);
	}
}

/** Starts a sign-in the admin approves on Treg's site. */
export async function startPairing(
	deps: TregServiceDeps,
	actorId: string
): Promise<{ code: string; loginId: string; url: string }> {
	const settings = await deps.settings();
	encryptionKey(settings);
	const started = await deps
		.clientFor(tregBaseUrl(settings.TREG_BASE_URL))
		.startCliPairing();
	prunePairings(Date.now());
	pendingPairings.set(started.loginId, { actorId, createdAt: Date.now() });
	return started;
}

async function persistToken(
	deps: TregServiceDeps,
	actorId: string,
	input: { email?: string | null; orgSlug?: string | null; token: string }
): Promise<void> {
	const [store, settings] = await Promise.all([deps.store(), deps.settings()]);
	const key = encryptionKey(settings);
	const baseUrl = tregBaseUrl(settings.TREG_BASE_URL);
	const client = deps.clientFor(baseUrl);
	const orgs = await client.listOrgs(input.token);
	const wanted = input.orgSlug?.trim() || null;
	const chosen: TregOrg | null = wanted
		? (orgs.find((org) => org.slug === wanted) ?? null)
		: (orgs[0] ?? null);
	if (wanted && !chosen) {
		throw new TregApiError(400, "That team is not on this Treg account.");
	}
	const email = input.email || (await client.getMe(input.token)).email;
	const existing = await loadConfig(store, settings);
	await store.saveConfig({
		...existing,
		baseUrl,
		encryptedToken: sealSecret(input.token, key),
		tokenHint: maskSecret(input.token),
		accountEmail: email ?? null,
		orgSlug: chosen?.slug ?? null,
		orgName: chosen?.name ?? null,
		connectedBy: actorId,
		connectedAt: new Date(),
	});
	await store.logAudit(actorId, "admin_socials.treg_connect", {
		orgSlug: chosen?.slug ?? null,
	});
}

/** Checks a sign-in started by this admin; saves the key once approved. */
export async function completePairing(
	deps: TregServiceDeps,
	actorId: string,
	loginId: string
): Promise<{ status: "approved" | "expired" | "pending" }> {
	prunePairings(Date.now());
	const pending = pendingPairings.get(loginId);
	if (!pending || pending.actorId !== actorId) {
		return { status: "expired" };
	}
	const settings = await deps.settings();
	const poll = await deps
		.clientFor(tregBaseUrl(settings.TREG_BASE_URL))
		.pollCliPairing(loginId);
	if (poll.status === "expired") {
		pendingPairings.delete(loginId);
		return { status: "expired" };
	}
	if (poll.status !== "approved" || !poll.token) {
		return { status: "pending" };
	}
	pendingPairings.delete(loginId);
	await persistToken(deps, actorId, {
		token: poll.token,
		email: poll.email ?? null,
	});
	return { status: "approved" };
}

export async function startEmailSignIn(
	deps: TregServiceDeps,
	email: string
): Promise<void> {
	const settings = await deps.settings();
	encryptionKey(settings);
	await deps
		.clientFor(tregBaseUrl(settings.TREG_BASE_URL))
		.startEmailLogin(email.trim());
}

export async function verifyEmailSignIn(
	deps: TregServiceDeps,
	actorId: string,
	input: { code: string; email: string }
): Promise<void> {
	const settings = await deps.settings();
	encryptionKey(settings);
	const verified = await deps
		.clientFor(tregBaseUrl(settings.TREG_BASE_URL))
		.verifyEmailLogin(input.email.trim(), input.code.trim());
	await persistToken(deps, actorId, {
		token: verified.token,
		email: verified.email,
	});
}

export function saveToken(
	deps: TregServiceDeps,
	actorId: string,
	input: { orgSlug?: string | null; token: string }
): Promise<void> {
	return persistToken(deps, actorId, {
		token: input.token.trim(),
		orgSlug: input.orgSlug ?? null,
	});
}

/** Picks the Treg team whose links and budget the posts use. */
export async function selectOrg(
	deps: TregServiceDeps,
	actorId: string,
	orgSlug: string
): Promise<void> {
	const [store, settings] = await Promise.all([deps.store(), deps.settings()]);
	const { auth, config } = await resolveTregAuth(store, settings);
	if (!auth.token) {
		throw new TregApiError(400, "Sign in to Treg first.");
	}
	const orgs = await deps.clientFor(auth.baseUrl).listOrgs(auth.token);
	const chosen = orgs.find((org) => org.slug === orgSlug.trim());
	if (!chosen) {
		throw new TregApiError(400, "That team is not on this Treg account.");
	}
	await store.saveConfig({
		...config,
		orgSlug: chosen.slug,
		orgName: chosen.name,
	});
	await store.logAudit(actorId, "admin_socials.treg_org_select", {
		orgSlug: chosen.slug,
	});
}

/** Forgets the saved sign-in. A TREG_TOKEN set on the server stays in use. */
export async function disconnect(
	deps: TregServiceDeps,
	actorId: string
): Promise<void> {
	const store = await deps.store();
	const existing = await store.getConfig();
	if (!existing?.encryptedToken) {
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

export function defaultTregDeps(): TregServiceDeps {
	return {
		clientFor: (baseUrl) => createTregClient(baseUrl),
		async settings() {
			const { env } = await import("@updatenight/env/server");
			return {
				TREG_BASE_URL: env.TREG_BASE_URL,
				TREG_ORG_SLUG: env.TREG_ORG_SLUG,
				TREG_TOKEN: env.TREG_TOKEN,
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
