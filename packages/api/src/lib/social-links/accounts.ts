import type {
	LinkedAccountRecord,
	SocialLinksStore,
} from "@updatenight/db/social-links";
import {
	MAX_LINKED_ACCOUNTS,
	type MySocialLinks,
	type SocialLinkOutcome,
	type SocialLinkPlatform,
	type SocialUnlinkResult,
} from "@updatenight/types/social-links";
import { SecretBoxError } from "../secret-box.ts";
import { linkBluesky } from "./bluesky.ts";
import { openLink, type SocialLinksConfig, sealLink } from "./config.ts";
import type { SocialLinksDeps } from "./deps.ts";
import { NoAnswerError } from "./http.ts";
import {
	finishMastodonLink,
	hashState,
	type MastodonApp,
	type MastodonSecret,
	mastodonAuthorizeUrl,
	mastodonOrigin,
	newLinkSecrets,
	registerMastodonApp,
	revokeMastodon,
} from "./mastodon.ts";
import { type AccountIdentity, SocialLinkError } from "./network.ts";

/** How long a member has to allow the link on their Mastodon server. */
const LINK_MS = 15 * 60 * 1000;
/** Servers clear away unused apps after a day; ours is renewed before that. */
const APP_MS = 12 * 60 * 60 * 1000;
const RECENT_COPIES = 20;

interface PendingLink extends MastodonApp {
	verifier: string;
}

/** Everything the account section and the composer show. No token in it. */
export async function mySocialLinks(
	userId: string,
	deps: SocialLinksDeps
): Promise<MySocialLinks> {
	const store = await deps.store();
	const [accounts, allowed, jobs] = await Promise.all([
		store.listAccounts(userId),
		deps.isPro(userId),
		store.listJobs(userId, RECENT_COPIES),
	]);
	return {
		accounts: accounts.map((account) => ({
			handle: account.handle,
			id: account.id,
			needsRelink: account.needsRelink,
			platform: account.platform,
			profileUrl: account.profileUrl,
			selected: account.selected,
		})),
		allowed,
		recent: jobs.map((job) => ({
			createdAt: job.createdAt.toISOString(),
			handle: job.handle,
			id: job.id,
			platform: job.platform,
			postId: job.postId,
			reason: job.reason,
			status: job.status,
			url: job.externalUrl,
		})),
	};
}

/** Refuses a member without the plan. */
export async function requirePro(
	userId: string,
	deps: SocialLinksDeps
): Promise<void> {
	if (!(await deps.isPro(userId))) {
		throw new SocialLinkError(403, "Linked accounts come with Pro.");
	}
}

const NO_ROOM = `You can link up to ${MAX_LINKED_ACCOUNTS} accounts. Unlink one first.`;

/**
 * Refuses one account too many, and says whether this one is linked already.
 * Linking the same one again is always fine.
 */
async function requireRoom(
	store: SocialLinksStore,
	userId: string,
	accountKey?: string
): Promise<boolean> {
	const accounts = await store.listAccounts(userId);
	const known = accounts.some((account) => account.accountKey === accountKey);
	if (!known && accounts.length >= MAX_LINKED_ACCOUNTS) {
		throw new SocialLinkError(409, NO_ROOM);
	}
	return known;
}

async function reachable<T>(work: Promise<T>, name: string): Promise<T> {
	try {
		return await work;
	} catch (error) {
		if (error instanceof NoAnswerError) {
			throw new SocialLinkError(502, `${name} could not be reached.`);
		}
		throw error;
	}
}

/**
 * Saves the sign-in when there is room for it. Two links at once, or an
 * account that is deleted meanwhile, show only afterwards, so both are
 * checked again and the sign-in goes when it may not stay.
 */
async function save(
	store: SocialLinksStore,
	config: SocialLinksConfig,
	deps: SocialLinksDeps,
	input: {
		identity: AccountIdentity;
		platform: SocialLinkPlatform;
		secret: object;
		userId: string;
	}
): Promise<void> {
	const { identity, platform, secret, userId } = input;
	const known = await requireRoom(store, userId, identity.accountKey);
	const saved = await store.saveAccount({
		...identity,
		platform,
		sealedSecret: sealLink(secret, config),
		userId,
	});
	const accounts = await store.listAccounts(userId);
	const tooMany = !known && accounts.length > MAX_LINKED_ACCOUNTS;
	if (!tooMany && (await deps.memberExists(userId))) {
		return;
	}
	await store.removeAccount(userId, saved.id);
	throw tooMany
		? new SocialLinkError(409, NO_ROOM)
		: new SocialLinkError(403, "This account is no longer there.");
}

export async function linkBlueskyAccount(
	userId: string,
	input: { appPassword: string; identifier: string },
	config: SocialLinksConfig,
	deps: SocialLinksDeps
): Promise<void> {
	await requirePro(userId, deps);
	const { identity, secret } = await reachable(
		linkBluesky(deps.fetcher, input.identifier, input.appPassword),
		"Bluesky"
	);
	const store = await deps.store();
	await save(store, config, deps, {
		identity,
		platform: "bluesky",
		secret,
		userId,
	});
}

/** Our app on a Mastodon server: the one of today, or a new one. */
async function appFor(
	origin: string,
	config: SocialLinksConfig,
	deps: SocialLinksDeps,
	store: SocialLinksStore
): Promise<MastodonApp> {
	const now = deps.now();
	const sealed = await store.getMastodonApp(
		origin,
		config.redirectUri,
		new Date(now.getTime() - APP_MS)
	);
	if (sealed) {
		try {
			return openLink<MastodonApp>(sealed, config);
		} catch (error) {
			// Sealed with an earlier key: register again.
			if (!(error instanceof SecretBoxError)) {
				throw error;
			}
		}
	}
	const app = await registerMastodonApp(deps.fetcher, origin, config);
	await store.saveMastodonApp(
		origin,
		config.redirectUri,
		sealLink(app, config),
		now
	);
	return app;
}

/** Starts a Mastodon link and answers the page of the member's server. */
export async function startMastodonLink(
	userId: string,
	server: string,
	config: SocialLinksConfig,
	deps: SocialLinksDeps
): Promise<string> {
	await requirePro(userId, deps);
	const origin = mastodonOrigin(server);
	if (!origin) {
		throw new SocialLinkError(
			400,
			"Enter your server's name, such as mastodon.social."
		);
	}
	const store = await deps.store();
	const app = await reachable(
		appFor(origin, config, deps, store),
		new URL(origin).host
	);
	const { state, verifier } = newLinkSecrets();
	const pending: PendingLink = { ...app, verifier };
	await store.saveLinkState({
		expiresAt: new Date(deps.now().getTime() + LINK_MS),
		origin,
		sealedSecret: sealLink(pending, config),
		stateHash: hashState(state),
		userId,
	});
	return mastodonAuthorizeUrl(origin, {
		clientId: app.clientId,
		redirectUri: config.redirectUri,
		state,
		verifier,
	});
}

/**
 * The member is back from their Mastodon server. The state is taken once and
 * only counts for the account that started the link, so nobody can put their
 * own account into somebody else's settings.
 */
export async function completeMastodonLink(
	userId: string,
	query: { code?: string; error?: string; state?: string },
	config: SocialLinksConfig,
	deps: SocialLinksDeps
): Promise<SocialLinkOutcome> {
	const store = await deps.store();
	const pending = query.state
		? await store.takeLinkState(hashState(query.state), userId, deps.now())
		: null;
	if (!pending) {
		return "expired";
	}
	if (query.error || !query.code) {
		return query.error === "access_denied" ? "denied" : "failed";
	}
	if (!(await deps.isPro(userId))) {
		return "plan";
	}
	try {
		const { clientId, clientSecret, verifier } = openLink<PendingLink>(
			pending.sealedSecret,
			config
		);
		const { identity, secret } = await finishMastodonLink(
			deps.fetcher,
			pending.origin,
			{
				app: { clientId, clientSecret },
				code: query.code,
				redirectUri: config.redirectUri,
				verifier,
			}
		);
		try {
			await save(store, config, deps, {
				identity,
				platform: "mastodon",
				secret,
				userId,
			});
		} catch (error) {
			await revokeMastodon(deps.fetcher, pending.origin, secret);
			throw error;
		}
		return "linked";
	} catch (error) {
		if (error instanceof SocialLinkError) {
			return error.status === 409 ? "limit" : "failed";
		}
		if (error instanceof NoAnswerError || error instanceof SecretBoxError) {
			return "failed";
		}
		throw error;
	}
}

/**
 * Unlinks an account: the saved sign-in is deleted first, then the network
 * is told where it can be. Null when the member has no such account.
 */
export async function unlinkAccount(
	userId: string,
	id: string,
	config: SocialLinksConfig,
	deps: SocialLinksDeps
): Promise<SocialUnlinkResult | null> {
	const store = await deps.store();
	const account = await store.removeAccount(userId, id);
	if (!account) {
		return null;
	}
	await store.failQueued(
		userId,
		account.accountKey,
		"The account was unlinked."
	);
	return {
		links: await mySocialLinks(userId, deps),
		revoked: await revoke(account, config, deps),
	};
}

async function revoke(
	account: LinkedAccountRecord,
	config: SocialLinksConfig,
	deps: SocialLinksDeps
): Promise<boolean> {
	// Bluesky has no way to end an app password from here.
	if (account.platform !== "mastodon") {
		return false;
	}
	try {
		return await revokeMastodon(
			deps.fetcher,
			account.origin,
			openLink<MastodonSecret>(account.sealedSecret, config)
		);
	} catch (error) {
		if (error instanceof SecretBoxError) {
			return false;
		}
		throw error;
	}
}
