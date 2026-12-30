// A made-up Bluesky and Mastodon server for the linked accounts of
// feature-social.scenes.mjs. They answer like the real ones, as far as Update
// Night asks them.

import { createHash } from "node:crypto";

export const APP_PASSWORD = "abcd-efgh-ijkl-mnop";
export const HANDLE = "bo.night-harbour.example";
export const SERVER = "mastodon.night-harbour.example";
/** A website that is not a Mastodon server. */
export const NO_SERVER = "plain.night-harbour.example";
const DID = "did:plc:boharbour";

/** What the two servers know, and the next answers that go wrong. */
export const network = {
	codes: new Map(),
	/** Path to status: the answer until it is taken out again. */
	fail: new Map(),
	/** Every word of a sign-in, none of which a browser may ever get. */
	secrets: new Set([APP_PASSWORD]),
	sent: [],
	tokens: new Set(),
};

const json = (body, status = 200) => Response.json(body, { status });
function secret(name) {
	const word = `${name}-made-up-${network.secrets.size}`;
	network.secrets.add(word);
	return word;
}

async function bluesky(request) {
	const url = new URL(request.url);
	const name = url.pathname.split(".").at(-1);
	if (network.fail.has(name)) {
		return json({ error: "Failed" }, network.fail.get(name));
	}
	if (name === "createSession") {
		const { identifier, password } = await request.json();
		return [HANDLE, DID].includes(identifier) && password === APP_PASSWORD
			? json({
					accessJwt: secret("access"),
					did: DID,
					handle: HANDLE,
					refreshJwt: secret("refresh"),
				})
			: json({ error: "AuthenticationRequired" }, 401);
	}
	if (name === "createRecord") {
		const { record, rkey } = await request.json();
		network.sent.push({ rkey, text: record.text, to: "bluesky" });
		return json({ uri: `at://${DID}/app.bsky.feed.post/${rkey}` });
	}
	if (name === "getRecord") {
		const rkey = url.searchParams.get("rkey");
		return network.sent.some((post) => post.rkey === rkey)
			? json({ value: {} })
			: json({ error: "RecordNotFound" }, 400);
	}
	return json({});
}

function askMember(url) {
	const back = new URL(url.searchParams.get("redirect_uri"));
	back.searchParams.set("state", url.searchParams.get("state"));
	const no = `${back}&error=access_denied`;
	const code = secret("code");
	network.codes.set(code, url.searchParams.get("code_challenge"));
	back.searchParams.set("code", code);
	return new Response(
		`<title>Made-up Mastodon</title><a href="${back}">Authorize</a> <a href="${no}">Deny</a>`,
		{ headers: { "content-type": "text/html" } }
	);
}

async function mastodon(request) {
	const url = new URL(request.url);
	const { pathname } = url;
	if (network.fail.has(pathname)) {
		return json({ error: "Failed" }, network.fail.get(pathname));
	}
	if (pathname === "/oauth/authorize") {
		return askMember(url);
	}
	if (pathname === "/api/v1/apps") {
		return json({ client_id: "made-up", client_secret: secret("client") });
	}
	if (pathname === "/api/v1/accounts/verify_credentials") {
		return json({ id: "42", url: `https://${SERVER}/@bo`, username: "bo" });
	}
	if (pathname === "/api/v2/instance") {
		return json({ configuration: { statuses: { max_characters: 500 } } });
	}
	const form = new URLSearchParams(await request.text());
	if (pathname === "/oauth/token") {
		const proof = createHash("sha256")
			.update(form.get("code_verifier") ?? "")
			.digest("base64url");
		if (network.codes.get(form.get("code")) !== proof) {
			return json({ error: "invalid_grant" }, 400);
		}
		const token = secret("token");
		network.tokens.add(token);
		return json({ access_token: token });
	}
	if (pathname === "/oauth/revoke") {
		network.tokens.delete(form.get("token"));
		return json({});
	}
	if (pathname === "/api/v1/statuses") {
		const token = request.headers.get("authorization")?.slice(7);
		if (!network.tokens.has(token)) {
			return json({ error: "The access token is invalid" }, 401);
		}
		network.sent.push({ text: form.get("status"), to: "mastodon" });
		return json({ url: `https://${SERVER}/@bo/${network.sent.length}` });
	}
	return json(null, 404);
}

export const answers = {
	"bsky.social": bluesky,
	[NO_SERVER]: () => new Response("<title>Just a website</title>"),
	[SERVER]: mastodon,
};
