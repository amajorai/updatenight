// Opens one page and says what is wrong with it, the way a person would
// notice: it is an error page, a script or a request failed, it is wider than
// the screen, a picture is broken, or a button has no name.

import { mkdirSync } from "node:fs";
import path from "node:path";
import { WEB } from "./real-site.stack.mjs";

const SETTLE_MS = 900;
/** A page that still shows only loading bars after this long is stuck. */
const LOADING_MS = 15_000;
const LINKS_PER_KIND = 6;
const ID_PART = /[\da-f]{24}|[\da-f-]{36}|\d+/g;
/** Words that only a mistake puts on a page. */
const BROKEN_WORDS =
	/\bundefined\b|\bNaN\b|\[object Object\]|Invalid Date|Something went wrong|Application error|\bnull\b/;
/** Pages that write about code may use those words. */
const ABOUT_CODE = /^\/(docs|news|tools|mcp|skills|agents|libraries|brands)\//;
const OUR_REQUEST = /^http:\/\/localhost:300[01]\//;
/** A picture of another site, which this test does not load. */
const OTHER_SITE = /url=https?%3A%2F%2F(?!localhost)/;

/**
 * WebKit's words for a request to our own site it dropped with the page, and
 * Next's for the same. An answer that is an error still counts (`response`).
 */
const DROPPED =
	/Fetch API cannot load http:\/\/localhost:300[01]\/\S* due to access control checks|Failed to fetch RSC payload for http:\/\/localhost:3001\/\S* Falling back to browser navigation\. TypeError: Load failed/;
/** The same without an address, or code: these count when no page was left. */
const DROPPED_SOMEWHERE =
	/^TypeError: Load failed$|^(?:Unhandled Promise Rejection: )?ChunkLoadError: Failed to load chunk /;
const LEAVING_MS = 2000;
/** Not a fault: the browser measures again in the next frame. */
const MEASURED_LATER = /^ResizeObserver loop/;
/** An invitation that does not exist, which the test opens on purpose. */
const NO_INVITATION = /\/organization\/get-invitation\?/;

/** Runs in the page: what can be seen to be wrong. */
function faults() {
	const main = document.querySelector("main") ?? document.body;
	const wide = [];
	if (main.scrollWidth > main.clientWidth + 1) {
		const edge = main.getBoundingClientRect().right;
		for (const element of main.querySelectorAll("*")) {
			const box = element.getBoundingClientRect();
			if (box.width > 0 && box.right > edge + 1 && wide.length < 3) {
				wide.push(
					`${element.tagName.toLowerCase()}.${String(element.className).slice(0, 90)} to ${Math.round(box.right)}`
				);
			}
		}
	}
	const seen = (element) =>
		element.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true });
	const name = (element) =>
		element.getAttribute("aria-label") ||
		element.getAttribute("aria-labelledby") ||
		element.title ||
		element.textContent.trim() ||
		element.querySelector("img[alt]:not([alt='']), svg title, [aria-label]");
	return {
		broken: [...document.images]
			.filter(
				(image) => image.complete && image.naturalWidth === 0 && seen(image)
			)
			.map((image) => image.currentSrc || image.src),
		links: [...document.querySelectorAll("a[href]")].map((a) => a.href),
		nameless: [...document.querySelectorAll("a[href], button")]
			.filter((element) => seen(element) && !name(element))
			// For the mouse only: neither the Tab key nor a screen reader gets there.
			.filter(
				(element) => !element.matches('[aria-hidden="true"][tabindex="-1"]')
			)
			.map((element) => element.outerHTML.slice(0, 160)),
		sideways: main.scrollWidth - main.clientWidth,
		text: main.innerText,
		title: document.title,
		wide,
	};
}

/** Runs in the page: it is there, with nothing loading where a person looks. */
function loaded() {
	if (!document.body || document.readyState !== "complete") {
		return false;
	}
	return ![
		...document.querySelectorAll(
			'[style*="--skullet-base"]:not([aria-hidden="true"]), .animate-spin'
		),
	].some((sign) => {
		const { bottom, height, top } = sign.getBoundingClientRect();
		return (
			height > 0 &&
			bottom > 0 &&
			top < window.innerHeight &&
			sign.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true })
		);
	});
}

/** Waits until the page shows its content, and says so when it never does. */
async function settle(page, problems) {
	const end = Date.now() + LOADING_MS;
	// Twice in a row: a page that sends the person on is empty in between.
	for (let good = 0; good < 2; ) {
		await page.waitForTimeout(SETTLE_MS / 2);
		// Fails while the browser is between two pages.
		good = (await page.evaluate(loaded).catch(() => false)) ? good + 1 : 0;
		if (good === 0 && Date.now() > end) {
			problems.add(`still loading after ${LOADING_MS / 1000} seconds`);
			return;
		}
	}
}

/** What the page did wrong, by itself, while it was open. */
export function listen(page) {
	const problems = new Set();
	let left = 0;
	page.on("request", (request) => {
		if (request.isNavigationRequest()) {
			left = Date.now();
		}
	});
	const justLeft = (text) =>
		DROPPED_SOMEWHERE.test(text) && Date.now() - left < LEAVING_MS;
	page.on("pageerror", (error) => {
		// The words are cut at their first colon into a name and a message, so
		// only the whole text can be compared.
		// WebKit leaves the stack empty for an error without a place in a script.
		const words = error.stack?.trim() || String(error).trim();
		const text = words || `no words, "${error.name}", on ${page.url()}`;
		if (!(DROPPED.test(text) || MEASURED_LATER.test(text) || justLeft(text))) {
			problems.add(`script error: ${text.slice(0, 400)}`);
		}
	});
	page.on("console", (message) => {
		const text = message.text();
		if (
			message.type() === "error" &&
			!text.includes("Failed to load resource") &&
			!DROPPED.test(text) &&
			!justLeft(text)
		) {
			problems.add(`console: ${text.slice(0, 400)}`);
		}
	});
	page.on("response", (response) => {
		const url = response.url();
		const own =
			OUR_REQUEST.test(url) &&
			!OTHER_SITE.test(url) &&
			!NO_INVITATION.test(url);
		if (
			own &&
			response.status() >= 400 &&
			!response.request().isNavigationRequest()
		) {
			problems.add(
				`${response.request().method()} ${url.replace(ID_PART, "#")} answered ${response.status()}`
			);
		}
	});
	return problems;
}

/** Adds what can be seen to be wrong on the page as it is now. */
export async function findFaults(page, problems, address) {
	const found = await page.evaluate(faults);
	if (found.sideways > 1) {
		problems.add(`${found.sideways}px too wide: ${found.wide.join(" | ")}`);
	}
	for (const src of found.broken.filter(
		(one) => OUR_REQUEST.test(one) && !OTHER_SITE.test(one)
	)) {
		problems.add(`broken picture ${src}`);
	}
	for (const html of found.nameless.slice(0, 3)) {
		problems.add(`no name: ${html}`);
	}
	const word = ABOUT_CODE.test(address) ? null : found.text.match(BROKEN_WORDS);
	if (word) {
		const at = Math.max(0, word.index - 60);
		problems.add(
			`says "${found.text.slice(at, at + 140).replaceAll("\n", " ")}"`
		);
	}
	return found;
}

/** Opens `address`, takes a picture and returns what is wrong with it. */
export async function lookAt(context, address, { links, shot }) {
	const page = await context.newPage();
	const problems = listen(page);
	const started = Date.now();
	let status = 0;
	let found = { title: "" };
	try {
		const answer = await page.goto(`${WEB}${address}`, {
			timeout: 30_000,
			waitUntil: "load",
		});
		status = answer?.status() ?? 0;
		await settle(page, problems);
		found = await findFaults(page, problems, address);
		if (status >= 400) {
			problems.add(`the page answered ${status}`);
		}
		for (const href of found.links.filter((one) => one.startsWith(WEB))) {
			links.set(href.split("#")[0], address);
		}
		mkdirSync(path.dirname(shot), { recursive: true });
		await page.screenshot({ path: shot, quality: 60, type: "jpeg" });
	} catch (error) {
		problems.add(`could not open: ${String(error).slice(0, 300)}`);
	}
	const at = new URL(page.url());
	await page.close();
	return {
		at: at.pathname + at.search,
		ms: Date.now() - started,
		problems: [...problems],
		status,
		title: found.title,
	};
}

/** Follows the links the pages had, a few of each kind, signed in. */
export async function checkLinks(links, person) {
	const kinds = new Map();
	for (const [href, from] of links) {
		const { pathname, search } = new URL(href);
		const parts = pathname.split("/");
		const kind = `${parts[1]}/${parts.length}${search ? "?" : ""}`;
		const some = kinds.get(kind) ?? [];
		if (some.length < LINKS_PER_KIND) {
			kinds.set(kind, [...some, [href, from]]);
		}
	}
	const queue = [...kinds.values()].flat();
	const problems = [];
	const Cookie = [...person.cookies].map(([k, v]) => `${k}=${v}`).join("; ");
	const worker = async () => {
		for (let next = queue.shift(); next; next = queue.shift()) {
			const [href, from] = next;
			const answer = await fetch(href, { headers: { Cookie } }).catch(
				() => null
			);
			if (!answer || answer.status >= 400) {
				problems.push(
					`${href.slice(WEB.length)} on ${from} answers ${answer?.status ?? "nothing"}`
				);
			}
			await answer?.body?.cancel();
		}
	};
	await Promise.all(Array.from({ length: 6 }, worker));
	return problems;
}
