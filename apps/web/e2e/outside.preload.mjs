// Loaded before the API (Bun) and the website (Node) in features.browser.mjs:
// what they ask of other sites goes to the made-up ones of outside.mjs.

import dns from "node:dns/promises";
import https from "node:https";
import path from "node:path";
import { request as ask, lookup } from "./outside.https.mjs";
import { ASKED, isHere, isMadeUp, OUTSIDE } from "./outside.mjs";

const ASKS_OTHERS =
	/(bulk.guarded-fetch|src.component-libraries-fetch|src.webhook-post|api.src.lib.preview)\.ts$/;

const failsHere = (init) =>
	new Headers(init?.headers).get("cookie")?.includes("made-up-failure=session");

const real = globalThis.fetch;
globalThis.fetch = Object.assign(async (input, init) => {
	const { hostname } = new URL(input instanceof Request ? input.url : input);
	// A scene with this cookie has a session that cannot be checked.
	if (String(input).endsWith("/get-session") && failsHere(init)) {
		return Response.json({ message: "made up" }, { status: 500 });
	}
	if (isHere(hostname)) {
		return real(input, init);
	}
	if (!isMadeUp(hostname)) {
		throw new TypeError(`fetch refused by the test: ${hostname}`);
	}
	const request = new Request(input, init);
	const headers = new Headers(request.headers);
	headers.set(ASKED, request.url);
	const body = await request.arrayBuffer();
	return real(OUTSIDE, {
		body: body.byteLength ? body : undefined,
		headers,
		method: request.method,
		redirect: "manual",
	});
}, real);

// The website's image optimizer uses node:https and looks the name up first.
if (!globalThis.Bun) {
	dns.lookup = lookup;
	https.request = ask;
}

// The API's own guarded requests use node:https with a pinned address.
globalThis.Bun?.plugin({
	name: "outside",
	setup(build) {
		const instead = path.join(import.meta.dirname, "outside.https.mjs");
		build.onLoad({ filter: ASKS_OTHERS }, async ({ path: file }) => ({
			contents: (await globalThis.Bun.file(file).text())
				.replace('from "node:https"', `from "${instead}"`)
				.replace('from "node:dns/promises"', `from "${instead}"`),
			loader: "ts",
		}));
	},
});
