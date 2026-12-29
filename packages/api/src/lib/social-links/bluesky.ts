import { createHash } from "node:crypto";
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
import { fitText, linkFacets } from "./text.ts";

/**
 * Bluesky through the AT Protocol, signed in with an app password. The main
 * password is never asked for, and one that is not shaped like an app
 * password is refused before anything is sent or stored.
 */

export const BLUESKY_ORIGIN = "https://bsky.social";
const NETWORK = "Bluesky";
const POSTS = "app.bsky.feed.post";
const LIMIT = { characters: 300, maxBytes: 3000 };
const APP_PASSWORD = /^[a-z0-9]{4}(?:-[a-z0-9]{4}){3}$/;
const LEADING_AT = /^@/;
const DID = /^did:[a-z]+:[A-Za-z0-9._:%-]+$/;
const KEY_LETTERS = "234567abcdefghijklmnopqrstuvwxyz";
const KEY_LENGTH = 13;
const CLOCK_VALUES = 1024;

export interface BlueskySecret {
	appPassword: string;
}

interface BlueskySession {
	accessToken: string;
	did: string;
	handle: string;
	refreshToken: string | null;
	/** The server that holds the account's posts. */
	server: string;
}

/** The account's own server, from the identity in the sign-in answer. */
function serverOf(json: unknown): string {
	const doc = (json as { didDoc?: { service?: unknown } } | null)?.didDoc;
	const services = Array.isArray(doc?.service) ? doc.service : [];
	const own = services.find(
		(service) => textField(service, "id")?.endsWith("#atproto_pds") === true
	);
	return httpsUrl(textField(own, "serviceEndpoint"))?.origin ?? BLUESKY_ORIGIN;
}

async function signIn(
	fetcher: SocialFetch,
	identifier: string,
	appPassword: string
): Promise<{ session: BlueskySession | null; status: number }> {
	const { json, status } = await fetcher(
		`${BLUESKY_ORIGIN}/xrpc/com.atproto.server.createSession`,
		{ json: { identifier, password: appPassword }, method: "POST" }
	);
	const accessToken = textField(json, "accessJwt");
	const did = textField(json, "did");
	if (!(isOk(status) && accessToken && did && DID.test(did))) {
		return { session: null, status: isOk(status) ? 502 : status };
	}
	return {
		session: {
			accessToken,
			did,
			handle: textField(json, "handle") ?? identifier,
			refreshToken: textField(json, "refreshJwt"),
			server: serverOf(json),
		},
		status,
	};
}

/** Ends the short sign-in; one that stays open ends by itself. */
async function signOut(
	fetcher: SocialFetch,
	session: BlueskySession
): Promise<void> {
	if (!session.refreshToken) {
		return;
	}
	try {
		await fetcher(`${BLUESKY_ORIGIN}/xrpc/com.atproto.server.deleteSession`, {
			headers: { authorization: `Bearer ${session.refreshToken}` },
			method: "POST",
		});
	} catch (error) {
		if (!(error instanceof NoAnswerError)) {
			throw error;
		}
	}
}

/** Checks a handle with its app password, and answers whose it is. */
export async function linkBluesky(
	fetcher: SocialFetch,
	identifier: string,
	password: string
): Promise<{ identity: AccountIdentity; secret: BlueskySecret }> {
	const handle = identifier.trim().replace(LEADING_AT, "").toLowerCase();
	const appPassword = password.trim().toLowerCase();
	if (!APP_PASSWORD.test(appPassword)) {
		throw new SocialLinkError(
			400,
			"That is not an app password. Make one in Bluesky under Settings, Privacy and security, App passwords. Never enter your main password here."
		);
	}
	const { session, status } = await signIn(fetcher, handle, appPassword);
	if (!session) {
		if (status === 429 || status >= 500) {
			throw new SocialLinkError(
				502,
				"Bluesky does not answer right now. Please try again in a few minutes."
			);
		}
		throw new SocialLinkError(
			422,
			"Bluesky did not accept this handle with this app password."
		);
	}
	await signOut(fetcher, session);
	return {
		identity: {
			accountKey: `bluesky:${session.did}`,
			handle: session.handle,
			origin: BLUESKY_ORIGIN,
			profileUrl: `https://bsky.app/profile/${session.did}`,
		},
		secret: { appPassword },
	};
}

/**
 * The name of the copy in the account's records. The same job always gives
 * the same name, and Bluesky holds one record per name, so a second try
 * finds the first one.
 */
export function recordKeyOf(key: string, createdAt: Date): string {
	const mix = createHash("sha256").update(key).digest().readUInt32BE(0);
	const micros = BigInt(createdAt.getTime()) * 1000n + BigInt(mix % 1000);
	const clock = BigInt(Math.floor(mix / 1000) % CLOCK_VALUES);
	let value = micros * BigInt(CLOCK_VALUES) + clock;
	let name = "";
	for (let i = 0; i < KEY_LENGTH; i++) {
		name = `${KEY_LETTERS[Number(value % 32n)]}${name}`;
		value /= 32n;
	}
	return name;
}

/** Whether an earlier try is there; null when Bluesky does not say. */
async function isThere(
	fetcher: SocialFetch,
	session: BlueskySession,
	rkey: string
): Promise<boolean | null> {
	const query = new URLSearchParams({
		collection: POSTS,
		repo: session.did,
		rkey,
	});
	try {
		const { json, status } = await fetcher(
			`${session.server}/xrpc/com.atproto.repo.getRecord?${query}`
		);
		if (isOk(status)) {
			return true;
		}
		return textField(json, "error") === "RecordNotFound" ? false : null;
	} catch (error) {
		if (error instanceof NoAnswerError) {
			return null;
		}
		throw error;
	}
}

async function createCopy(
	fetcher: SocialFetch,
	session: BlueskySession,
	copy: CopyToSend
): Promise<SendResult> {
	const rkey = recordKeyOf(copy.key, copy.createdAt);
	const url = `https://bsky.app/profile/${session.did}/post/${rkey}`;
	if (copy.maybeSent) {
		const there = await isThere(fetcher, session, rkey);
		if (there !== false) {
			return there ? { kind: "sent", url } : { kind: "unknown" };
		}
	}
	const text = fitText(copy.text, copy.postUrl, LIMIT);
	if (!(await copy.startPosting())) {
		return { kind: "dropped" };
	}
	try {
		const { status } = await fetcher(
			`${session.server}/xrpc/com.atproto.repo.createRecord`,
			{
				headers: { authorization: `Bearer ${session.accessToken}` },
				json: {
					collection: POSTS,
					record: {
						$type: POSTS,
						createdAt: copy.createdAt.toISOString(),
						facets: linkFacets(text),
						text,
					},
					repo: session.did,
					rkey,
				},
				method: "POST",
			}
		);
		return postOutcome(status, NETWORK, () => url);
	} catch (error) {
		if (error instanceof NoAnswerError) {
			return noAnswer(error);
		}
		throw error;
	}
}

/** What a post request without an answer comes to. */
function noAnswer(error: NoAnswerError): SendResult {
	return error.sent ? { kind: "unknown" } : refusalOf(503, NETWORK);
}

export async function sendToBluesky(
	fetcher: SocialFetch,
	account: { accountKey: string; secret: BlueskySecret },
	copy: CopyToSend
): Promise<SendResult> {
	// The account's permanent name, so a changed handle keeps working.
	const did = account.accountKey.slice("bluesky:".length);
	let signedIn: Awaited<ReturnType<typeof signIn>>;
	try {
		signedIn = await signIn(fetcher, did, account.secret.appPassword);
	} catch (error) {
		if (error instanceof NoAnswerError) {
			return refusalOf(503, NETWORK);
		}
		throw error;
	}
	const { session, status } = signedIn;
	if (!session) {
		return refusalOf(status, NETWORK);
	}
	const result = await createCopy(fetcher, session, copy);
	await signOut(fetcher, session);
	return result;
}
