import { createHash, randomBytes } from "node:crypto";
import {
	httpsUrl,
	NoAnswerError,
	type SocialFetch,
	textField,
} from "./http.ts";
import {
	type AccountIdentity,
	type CopyToSend,
	isOk,
	postOutcome,
	refusalOf,
	type SendResult,
	SocialLinkError,
} from "./network.ts";
import { fitText } from "./text.ts";

/**
 * Mastodon: Update Night registers itself with the member's own server, and
 * the member allows it there (OAuth with state and PKCE). The host is what
 * the member typed, so every request goes through the guarded fetch.
 */

const NETWORK = "Mastodon";
export const MASTODON_SCOPES = "read:accounts write:statuses";
const DEFAULT_CHARACTERS = 500;
const DEFAULT_LINK_COST = 23;
const MOST_CHARACTERS = 5000;
const HOST =
	/^(?=.{4,253}$)(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z][a-z0-9-]{1,62}$/;
/** A web address up to its server, then the path a browser shows after it. */
const WEB_ADDRESS = /^https?:\/\/([^/?#]*).*$/i;
/** A profile's path, for an address that was copied without its https. */
const PROFILE_PATH = /\/@.*$/;
const TRAILING_SLASHES = /\/+$/;
const ACCOUNT_ID = /^[A-Za-z0-9_-]{1,64}$/;
const USERNAME = /^[\p{L}\p{N}_.-]{1,64}$/u;
// An @name without a server would name a stranger on the member's server.
const LOCAL_MENTION = /(^|[^\p{L}\p{N}/@])@(?=[a-z0-9_]+(?![a-z0-9_.-]*@))/giu;
const JOINER = "\u2060";

export interface MastodonApp {
	clientId: string;
	clientSecret: string;
}

export interface MastodonSecret extends MastodonApp {
	accessToken: string;
}

/**
 * The server in what a member typed ("mastodon.social", the address of a page
 * there, or "@ada@mastodon.social") as an https origin, or null.
 */
export function mastodonOrigin(typed: string): string | null {
	const text = typed
		.trim()
		.replace(WEB_ADDRESS, "$1")
		.replace(PROFILE_PATH, "")
		.replace(TRAILING_SLASHES, "");
	const host = text.slice(text.lastIndexOf("@") + 1).toLowerCase();
	return HOST.test(host) ? `https://${host}` : null;
}

/** Registers Update Night with a server. */
export async function registerMastodonApp(
	fetcher: SocialFetch,
	origin: string,
	{ redirectUri, siteUrl }: { redirectUri: string; siteUrl: string }
): Promise<MastodonApp> {
	const { json, status } = await fetcher(`${origin}/api/v1/apps`, {
		form: {
			client_name: "Update Night",
			redirect_uris: redirectUri,
			scopes: MASTODON_SCOPES,
			website: siteUrl,
		},
		method: "POST",
	});
	const clientId = textField(json, "client_id");
	const clientSecret = textField(json, "client_secret");
	if (!(isOk(status) && clientId && clientSecret)) {
		throw new SocialLinkError(
			422,
			"That server does not answer like a Mastodon server. Check the name."
		);
	}
	return { clientId, clientSecret };
}

export function newLinkSecrets(): { state: string; verifier: string } {
	return {
		state: randomBytes(32).toString("base64url"),
		verifier: randomBytes(48).toString("base64url"),
	};
}

export function hashState(state: string): string {
	return createHash("sha256").update(state).digest("hex");
}

/** Where the member allows Update Night on their server. */
export function mastodonAuthorizeUrl(
	origin: string,
	input: {
		clientId: string;
		redirectUri: string;
		state: string;
		verifier: string;
	}
): string {
	const url = new URL("/oauth/authorize", origin);
	url.search = new URLSearchParams({
		client_id: input.clientId,
		code_challenge: createHash("sha256")
			.update(input.verifier)
			.digest("base64url"),
		code_challenge_method: "S256",
		redirect_uri: input.redirectUri,
		response_type: "code",
		scope: MASTODON_SCOPES,
		state: input.state,
	}).toString();
	return url.href;
}

/** Trades the code from the server for a token, and reads whose it is. */
export async function finishMastodonLink(
	fetcher: SocialFetch,
	origin: string,
	input: {
		app: MastodonApp;
		code: string;
		redirectUri: string;
		verifier: string;
	}
): Promise<{ identity: AccountIdentity; secret: MastodonSecret }> {
	const { clientId, clientSecret } = input.app;
	const token = await fetcher(`${origin}/oauth/token`, {
		form: {
			client_id: clientId,
			client_secret: clientSecret,
			code: input.code,
			code_verifier: input.verifier,
			grant_type: "authorization_code",
			redirect_uri: input.redirectUri,
			scope: MASTODON_SCOPES,
		},
		method: "POST",
	});
	const accessToken = textField(token.json, "access_token");
	if (!(isOk(token.status) && accessToken)) {
		throw new SocialLinkError(422, "The server did not allow the link.");
	}
	const secret = { accessToken, clientId, clientSecret };
	const me = await fetcher(`${origin}/api/v1/accounts/verify_credentials`, {
		headers: { authorization: `Bearer ${accessToken}` },
	});
	const id = textField(me.json, "id");
	const username = textField(me.json, "username");
	if (
		!(
			isOk(me.status) &&
			id &&
			username &&
			ACCOUNT_ID.test(id) &&
			USERNAME.test(username)
		)
	) {
		await revokeMastodon(fetcher, origin, secret);
		throw new SocialLinkError(
			422,
			"The server did not say whose account it is."
		);
	}
	const { host } = new URL(origin);
	const profile = httpsUrl(textField(me.json, "url"));
	return {
		identity: {
			accountKey: `mastodon:${origin}:${id}`,
			handle: `${username}@${host}`,
			origin,
			profileUrl:
				profile?.host === host
					? profile.href
					: `${origin}/@${encodeURIComponent(username)}`,
		},
		secret,
	};
}

/** Ends the token on the member's server; false when it did not confirm. */
export async function revokeMastodon(
	fetcher: SocialFetch,
	origin: string,
	secret: MastodonSecret
): Promise<boolean> {
	try {
		const { status } = await fetcher(`${origin}/oauth/revoke`, {
			form: {
				client_id: secret.clientId,
				client_secret: secret.clientSecret,
				token: secret.accessToken,
			},
			method: "POST",
		});
		return isOk(status);
	} catch (error) {
		if (error instanceof NoAnswerError) {
			return false;
		}
		throw error;
	}
}

function countIn(value: unknown, fallback: number): number {
	return typeof value === "number" && Number.isInteger(value) && value > 0
		? Math.min(value, MOST_CHARACTERS)
		: fallback;
}

/** How long a post may be on this server; Mastodon's own limit if unsaid. */
async function limitOf(fetcher: SocialFetch, origin: string) {
	let statuses: Record<string, unknown> | undefined;
	try {
		const { json } = await fetcher(`${origin}/api/v2/instance`);
		statuses = (
			json as {
				configuration?: { statuses?: Record<string, unknown> };
			} | null
		)?.configuration?.statuses;
	} catch (error) {
		if (!(error instanceof NoAnswerError)) {
			throw error;
		}
	}
	return {
		characters: countIn(statuses?.max_characters, DEFAULT_CHARACTERS),
		linkCost: countIn(statuses?.characters_reserved_per_url, DEFAULT_LINK_COST),
	};
}

export async function sendToMastodon(
	fetcher: SocialFetch,
	account: { origin: string; secret: MastodonSecret },
	copy: CopyToSend
): Promise<SendResult> {
	const { origin, secret } = account;
	const text = copy.text.replace(LOCAL_MENTION, `$1@${JOINER}`);
	const status = fitText(text, copy.postUrl, await limitOf(fetcher, origin));
	if (!(await copy.startPosting())) {
		return { kind: "dropped" };
	}
	try {
		const answer = await fetcher(`${origin}/api/v1/statuses`, {
			form: { status },
			headers: {
				authorization: `Bearer ${secret.accessToken}`,
				// The server answers a second request with this key, for about an
				// hour, with the first post instead of a new one.
				"idempotency-key": `updatenight-${copy.key}`,
			},
			method: "POST",
		});
		return postOutcome(
			answer.status,
			NETWORK,
			() => httpsUrl(textField(answer.json, "url"))?.href ?? null
		);
	} catch (error) {
		if (error instanceof NoAnswerError) {
			return error.sent ? { kind: "unknown" } : refusalOf(503, NETWORK);
		}
		throw error;
	}
}
