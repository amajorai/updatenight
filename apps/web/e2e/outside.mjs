// The other sites of features.browser.mjs, all made up: one small server on
// this machine that answers for every host name in a feature-*.outside.mjs
// file. Such a file exports `answers`, a function per host name that gets the
// Request and returns a Response. The API and the website are started with
// outside.preload.mjs, which sends their requests here, and the browser's come
// through outsideRoute. A host nobody answers for cannot be reached.

import { readdirSync } from "node:fs";
import { createServer } from "node:http";
import path from "node:path";
import { pathToFileURL } from "node:url";

export const OUTSIDE = "http://127.0.0.1:3999/";
/** Carries the address that was asked for. */
export const ASKED = "x-outside-url";
const OUTSIDE_FILE = /^feature-.+\.outside\.mjs$/;
const HERE = new Set(["localhost", "127.0.0.1", "[::1]"]);

const answers = {};
for (const file of readdirSync(import.meta.dirname)) {
	if (OUTSIDE_FILE.test(file)) {
		const at = pathToFileURL(path.join(import.meta.dirname, file)).href;
		Object.assign(answers, (await import(at)).answers);
	}
}

export const isHere = (hostname) => HERE.has(hostname);
export const isMadeUp = (hostname) => Object.hasOwn(answers, hostname);

let server;
export async function startOutside() {
	server = createServer(async (incoming, outgoing) => {
		// A kept connection could close just as somebody asks through it again.
		outgoing.setHeader("connection", "close");
		const chunks = [];
		for await (const chunk of incoming) {
			chunks.push(chunk);
		}
		const { [ASKED]: asked, ...headers } = incoming.headers;
		const bodyless = ["GET", "HEAD"].includes(incoming.method);
		try {
			const answer = await answers[new URL(asked).hostname](
				new Request(asked, {
					body: bodyless ? undefined : Buffer.concat(chunks),
					headers,
					method: incoming.method,
				})
			);
			outgoing.writeHead(answer.status, Object.fromEntries(answer.headers));
			outgoing.end(Buffer.from(await answer.arrayBuffer()));
		} catch (error) {
			console.log(`outside: ${asked}: ${error}`);
			outgoing.writeHead(500).end();
		}
	});
	await new Promise((resolve) => server.listen(3999, "127.0.0.1", resolve));
}

export const stopOutside = () => server?.close();

/** For context.route: made-up sites answer, every other one is out of reach. */
export async function outsideRoute(route) {
	const request = route.request();
	if (!isMadeUp(new URL(request.url()).hostname)) {
		return route.abort();
	}
	const answer = await fetch(OUTSIDE, {
		headers: { [ASKED]: request.url() },
		redirect: "manual",
	});
	await route.fulfill({
		body: Buffer.from(await answer.arrayBuffer()),
		headers: Object.fromEntries(answer.headers),
		status: answer.status,
	});
}
