import { createHash } from "node:crypto";
import {
	NoAnswerError,
	type SocialAnswer,
	type SocialFetch,
	type SocialRequest,
} from "../src/lib/social-links/http.ts";

// A Bluesky and a Mastodon server that live in memory. No test ever reaches
// a real network. `fail` answers the next calls of a path with a status, or
// with no answer: "lost" after the server did its work, "unreached" before.

export type Failure = number | "lost" | "unreached";

export const APP_PASSWORD = "abcd-efgh-ijkl-mnop";
export const ADA_DID = "did:plc:ada";
export const MASTODON = "https://mastodon.test";

export interface FakeCall {
	path: string;
	request: SocialRequest;
	url: string;
}

const json = (status: number, body: unknown): SocialAnswer => ({
	json: body,
	status,
});

export function fakeNetworks() {
	const calls: FakeCall[] = [];
	const failures = new Map<string, Failure[]>();
	/** Bluesky posts by record key. */
	const records = new Map<string, Record<string, unknown>>();
	/** Mastodon posts by idempotency key. */
	const statuses = new Map<string, string>();
	const tokens = new Set<string>();
	/** The code a member's approval gives, with the challenge it belongs to. */
	const codes = new Map<string, string>();
	const limits = { max: 500 };
	let issued = 0;

	function bluesky(name: string, url: URL, request: SocialRequest) {
		const body = request.json as Record<string, unknown> | undefined;
		if (name === "createSession") {
			const known =
				body?.identifier === "ada.test" || body?.identifier === ADA_DID;
			return known && body?.password === APP_PASSWORD
				? json(200, {
						accessJwt: "access-secret",
						did: ADA_DID,
						didDoc: {
							service: [
								{
									id: "#atproto_pds",
									serviceEndpoint: "https://pds.test",
								},
							],
						},
						handle: "ada.test",
						refreshJwt: "refresh-secret",
					})
				: json(401, { error: "AuthenticationRequired" });
		}
		if (name === "createRecord") {
			const rkey = String(body?.rkey);
			if (records.has(rkey)) {
				return json(400, { error: "InvalidRequest" });
			}
			records.set(rkey, body?.record as Record<string, unknown>);
			return json(200, { uri: `at://${ADA_DID}/app.bsky.feed.post/${rkey}` });
		}
		if (name === "getRecord") {
			return records.has(url.searchParams.get("rkey") ?? "")
				? json(200, { value: {} })
				: json(400, { error: "RecordNotFound" });
		}
		return json(200, null);
	}

	function token(form: Record<string, string>) {
		const challenge = createHash("sha256")
			.update(form.code_verifier ?? "")
			.digest("base64url");
		if (!form.code || codes.get(form.code) !== challenge) {
			return json(400, { error: "invalid_grant" });
		}
		codes.delete(form.code);
		issued += 1;
		const accessToken = `mastodon-token-${issued}`;
		tokens.add(accessToken);
		return json(200, { access_token: accessToken });
	}

	function publish(request: SocialRequest) {
		const bearer = request.headers?.authorization?.slice("Bearer ".length);
		if (!(bearer && tokens.has(bearer))) {
			return json(401, { error: "The access token is invalid" });
		}
		const key = request.headers?.["idempotency-key"] ?? "";
		statuses.set(key, request.form?.status ?? "");
		return json(200, { url: `${MASTODON}/@ada/${statuses.size}` });
	}

	function mastodon(path: string, request: SocialRequest) {
		switch (path) {
			case "/api/v1/apps":
				return json(200, {
					client_id: "client-id",
					client_secret: "client-secret",
				});
			case "/oauth/token":
				return token(request.form ?? {});
			case "/oauth/revoke":
				tokens.delete(request.form?.token ?? "");
				return json(200, {});
			case "/api/v1/accounts/verify_credentials":
				return json(200, {
					id: "42",
					url: `${MASTODON}/@ada`,
					username: "ada",
				});
			case "/api/v2/instance":
				return json(200, {
					configuration: {
						statuses: {
							characters_reserved_per_url: 23,
							max_characters: limits.max,
						},
					},
				});
			case "/api/v1/statuses":
				return publish(request);
			default:
				return json(404, null);
		}
	}

	const fetcher: SocialFetch = async (address, request = {}) => {
		await Promise.resolve();
		const url = new URL(address);
		const xrpc = url.pathname.startsWith("/xrpc/");
		const path = xrpc ? (url.pathname.split(".").at(-1) ?? "") : url.pathname;
		calls.push({ path, request, url: address });
		const failure = failures.get(path)?.shift();
		if (failure === "unreached") {
			throw new NoAnswerError(false);
		}
		if (typeof failure === "number") {
			return json(failure, { error: "Failed" });
		}
		const answer = xrpc
			? bluesky(path, url, request)
			: mastodon(url.pathname, request);
		if (failure === "lost") {
			throw new NoAnswerError(true);
		}
		return answer;
	};

	return {
		/** The member allows the link; answers the code for the address. */
		allow(authorizeUrl: string): { code: string; state: string } {
			const query = new URL(authorizeUrl).searchParams;
			const code = `code-${codes.size + 1}`;
			codes.set(code, query.get("code_challenge") ?? "");
			return { code, state: query.get("state") ?? "" };
		},
		calls,
		callsTo: (path: string) => calls.filter((call) => call.path === path),
		fail(path: string, ...next: Failure[]) {
			failures.set(path, next);
		},
		fetcher,
		limits,
		records,
		statuses,
		tokens,
	};
}

export type FakeNetworks = ReturnType<typeof fakeNetworks>;
