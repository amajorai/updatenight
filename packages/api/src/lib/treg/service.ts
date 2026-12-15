// What the admin Socials page reads and changes: its status (sign-in, teams,
// Treg links, accounts, last posts), linking a new account on Treg, and the
// accounts Update Night posts to. Posting lives in dispatch.ts.

import { randomUUID } from "node:crypto";
import type {
	SocialDispatchRecord,
	TregAccountTarget,
	TregSocialPlatform,
} from "@updatenight/db/social-treg";
import { loadConfig, resolveTregAuth, type TregServiceDeps } from "./auth.ts";
import { TregApiError, type TregConnection, type TregOrg } from "./client.ts";
import { TREG_PLATFORM_META } from "./platforms.ts";

export const MAX_ACCOUNTS = 20;
const DISPATCHES_SHOWN = 15;

export interface PublicDispatch {
	createdAt: string;
	id: string;
	linkUrl: string | null;
	mediaUrl: string | null;
	results: {
		accountId: string;
		costUsd: number | null;
		error: string | null;
		externalUrl: string | null;
		label: string;
		platform: TregSocialPlatform;
		status: "failed" | "sent";
	}[];
	text: string;
}

export interface PublicAccount extends Omit<TregAccountTarget, "updatedAt"> {
	updatedAt: string;
}

export interface SocialsStatus {
	accountEmail: string | null;
	accounts: PublicAccount[];
	baseUrl: string;
	connected: boolean;
	connectedAt: string | null;
	connections: TregConnection[];
	connectionsError: string | null;
	dispatches: PublicDispatch[];
	orgName: string | null;
	orgSlug: string | null;
	orgs: TregOrg[];
	tokenHint: string | null;
	tokenSource: "db" | "env" | "none";
}

export function publicDispatch(record: SocialDispatchRecord): PublicDispatch {
	return {
		id: record.id,
		text: record.text,
		linkUrl: record.linkUrl,
		mediaUrl: record.mediaUrl,
		createdAt: record.createdAt.toISOString(),
		results: record.results.map((result) => ({
			accountId: result.accountId,
			platform: result.platform,
			label: result.label,
			status: result.status,
			error: result.error,
			externalUrl: result.externalUrl?.startsWith("https://")
				? result.externalUrl
				: null,
			costUsd: result.costUsd,
		})),
	};
}

function publicAccount(account: TregAccountTarget): PublicAccount {
	return { ...account, updatedAt: account.updatedAt.toISOString() };
}

export async function socialsStatus(
	deps: TregServiceDeps
): Promise<SocialsStatus> {
	const [store, settings] = await Promise.all([deps.store(), deps.settings()]);
	const [{ auth, config }, dispatches] = await Promise.all([
		resolveTregAuth(store, settings),
		store.listDispatches(DISPATCHES_SHOWN),
	]);
	let orgs: TregOrg[] = [];
	let connections: TregConnection[] = [];
	let connectionsError = auth.problem;
	let { orgSlug, orgName } = auth;
	if (auth.token) {
		const client = deps.clientFor(auth.baseUrl);
		try {
			orgs = await client.listOrgs(auth.token);
			const current = orgs.find((org) => org.slug === orgSlug) ?? null;
			const picked = current ?? (orgSlug ? null : (orgs[0] ?? null));
			orgSlug = picked?.slug ?? orgSlug;
			orgName = picked?.name ?? orgName;
			connections = await client.listConnections(auth.token, orgSlug);
		} catch (error) {
			if (!(error instanceof TregApiError)) {
				throw error;
			}
			connectionsError = error.message;
		}
	}
	return {
		connected: Boolean(auth.token),
		tokenSource: auth.source,
		tokenHint: auth.tokenHint,
		accountEmail: auth.accountEmail,
		baseUrl: auth.baseUrl,
		orgSlug,
		orgName,
		connectedAt: config.connectedAt?.toISOString() ?? null,
		orgs,
		connections,
		connectionsError,
		accounts: config.accounts.map(publicAccount),
		dispatches: dispatches.map(publicDispatch),
	};
}

/** Asks Treg for the page where the admin lets Treg post to an account. */
export async function startLink(
	deps: TregServiceDeps,
	platform: TregSocialPlatform
): Promise<{ consentUrl: string; state: string }> {
	const [store, settings] = await Promise.all([deps.store(), deps.settings()]);
	const { auth } = await resolveTregAuth(store, settings);
	if (!auth.token) {
		throw new TregApiError(400, "Sign in to Treg first.");
	}
	return deps.clientFor(auth.baseUrl).startOAuthConnection({
		token: auth.token,
		orgSlug: auth.orgSlug,
		provider: platform,
		capability: TREG_PLATFORM_META[platform].capability,
	});
}

export interface AccountInput {
	defaultSuffix: string;
	enabled: boolean;
	handle: string;
	label: string;
	maxLength: number;
	platform: TregSocialPlatform;
	resourceRef: string;
	tregConnectionId: number | null;
}

function checkAccount(input: AccountInput): void {
	const meta = TREG_PLATFORM_META[input.platform];
	// LinkedIn's author and similar ids can come from the Treg link instead.
	if (
		meta.requiresResourceRef &&
		!input.resourceRef.trim() &&
		input.tregConnectionId === null
	) {
		throw new TregApiError(
			400,
			`Add the ${meta.resourceRefLabel} or choose a Treg link.`
		);
	}
}

/**
 * Adds an account (`accountId` null) or changes one. Answers null when the
 * account to change is not there.
 */
export async function saveAccount(
	deps: TregServiceDeps,
	actorId: string,
	input: AccountInput,
	accountId: string | null
): Promise<TregAccountTarget | null> {
	checkAccount(input);
	const [store, settings] = await Promise.all([deps.store(), deps.settings()]);
	const config = await loadConfig(store, settings);
	if (accountId !== null && !config.accounts.some((a) => a.id === accountId)) {
		return null;
	}
	if (accountId === null && config.accounts.length >= MAX_ACCOUNTS) {
		throw new TregApiError(
			400,
			`You can set up ${MAX_ACCOUNTS} accounts at most.`
		);
	}
	const account: TregAccountTarget = {
		id: accountId ?? randomUUID(),
		platform: input.platform,
		label: input.label.trim(),
		handle: input.handle.trim(),
		resourceRef: input.resourceRef.trim(),
		tregConnectionId: input.tregConnectionId,
		enabled: input.enabled,
		defaultSuffix: input.defaultSuffix.trim(),
		maxLength: input.maxLength,
		updatedAt: new Date(),
	};
	const accounts =
		accountId === null
			? [...config.accounts, account]
			: config.accounts.map((item) => (item.id === accountId ? account : item));
	await store.saveConfig({ ...config, accounts });
	await store.logAudit(actorId, "admin_socials.account_save", {
		accountId: account.id,
		platform: account.platform,
	});
	return account;
}

/** Removes an account; false when it is not there. */
export async function removeAccount(
	deps: TregServiceDeps,
	actorId: string,
	accountId: string
): Promise<boolean> {
	const store = await deps.store();
	const config = await store.getConfig();
	if (!config?.accounts.some((a) => a.id === accountId)) {
		return false;
	}
	await store.saveConfig({
		...config,
		accounts: config.accounts.filter((a) => a.id !== accountId),
	});
	await store.logAudit(actorId, "admin_socials.account_remove", { accountId });
	return true;
}
