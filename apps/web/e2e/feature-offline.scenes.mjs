// The site without a connection: the offline worker (public/sw.js and its
// parts) is installed by a real browser, a page seen before opens again, and a
// page never seen shows the offline page.

import { WEB } from "./real-site.stack.mjs";

/** The worker fetches a page and its files again, beside other browsers. */
const COPIES_MS = 30_000;
const PART = /\/sw-[a-z]+\.js\?v=\$\{PARTS\}/g;

/** Every file of the worker must come fresh, or a browser keeps an old one. */
async function checkHeaders(request) {
	const main = await request.get(`${WEB}/sw.js`);
	const parts = (await main.text()).match(PART) ?? [];
	if (parts.length === 0) {
		throw new Error("sw.js names no parts");
	}
	for (const address of ["/sw.js", "/sw-push.js", ...parts]) {
		const answer = await request.get(`${WEB}${address}`);
		const headers = answer.headers();
		if (
			!(
				answer.ok() &&
				headers["cache-control"]?.includes("no-store") &&
				headers["content-type"]?.startsWith("application/javascript")
			)
		) {
			throw new Error(
				`${address} answers ${answer.status()}, ${headers["cache-control"]}, ${headers["content-type"]}`
			);
		}
	}
}

/** The addresses the worker has put a copy of on the device. */
function keptPages(page) {
	return page.evaluate(async () => {
		const cache = await caches.open("un-pages-v1");
		return (await cache.keys()).map((one) => one.url);
	});
}

/** Waits until the worker has put copies of these pages on the device. */
async function waitForCopies(page, paths) {
	let missing = paths;
	const end = Date.now() + COPIES_MS;
	while (Date.now() < end) {
		// WebKit can answer "Internal error" while the worker writes.
		const kept = await keptPages(page).catch(() => []);
		missing = paths.filter((path) => !kept.includes(`${WEB}${path}`));
		if (missing.length === 0) {
			return;
		}
		await page.waitForTimeout(250);
	}
	throw new Error(`not saved on the device: ${missing.join(", ")}`);
}

/** The home page, with the worker in charge of it. */
async function openWithWorker(open, page) {
	await open("/");
	await page.waitForFunction(() => navigator.serviceWorker.controller);
	// The page asks for its own copy: a person who leaves before has none.
	await waitForCopies(page, ["/"]);
}

/**
 * Cuts the connection, and makes sure that the worker has none either. The
 * browser can give the worker its connection back while the page stays cut
 * (seen in Chromium), so the worker's own requests fail here as well.
 */
async function cut(context) {
	await context.setOffline(true);
	const [worker] = context.serviceWorkers();
	const reached = await worker.evaluate(() =>
		fetch("/version.json", { cache: "no-store" }).then(
			() => true,
			() => false
		)
	);
	if (reached) {
		throw new Error("the worker still has a connection");
	}
	await worker.evaluate(() => {
		self.connected = self.fetch;
		self.fetch = () => Promise.reject(new TypeError("Failed to fetch"));
	});
}

/** Gives the connection back, to the worker as well. */
async function join(context) {
	const [worker] = context.serviceWorkers();
	await worker.evaluate(() => {
		self.fetch = self.connected ?? self.fetch;
	});
	await context.setOffline(false);
}

/** Playwright's WebKit can not open a page without a connection. */
const canCut = (context) => context.browser().browserType().name() !== "webkit";

// What the browser prints when a request has no connection.
const expected = ["console:", "script error"];
// The other features do without the worker (features.browser.mjs).
const WORKER = { serviceWorkers: "allow" };

// Each scene opens one page without a connection, in a browser of its own.
export const scenes = [
	{
		context: WORKER,
		expected,
		name: "seen-before",
		play: async ({ context, open, page, shot }) => {
			await checkHeaders(context.request);
			await openWithWorker(open, page);
			await open("/news");
			const heading = await page.locator("h1").first().innerText();
			await waitForCopies(page, ["/", "/news", "/offline"]);
			if (!canCut(context)) {
				return;
			}
			await cut(context);
			await open("/news");
			await page.locator("h1", { hasText: heading }).first().waitFor();
			await shot("1-seen-before");
		},
	},
	{
		context: WORKER,
		expected,
		name: "never-seen",
		play: async ({ context, open, page, shot }) => {
			await openWithWorker(open, page);
			await waitForCopies(page, ["/", "/offline"]);
			if ((await keptPages(page)).includes(`${WEB}/events`)) {
				throw new Error("/events was saved without a visit");
			}
			if (!canCut(context)) {
				return;
			}
			await cut(context);
			await open("/events");
			const offline = page.getByRole("heading", { name: "You're offline" });
			await offline.waitFor();
			await shot("2-never-seen");
			await join(context);
			await open("/events");
			await offline.waitFor({ state: "detached" });
		},
	},
];
