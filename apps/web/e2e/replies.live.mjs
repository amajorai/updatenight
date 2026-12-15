// Live check of Threads-style replies (#147) on a running site.
//
// PHASE=read (default) only reads, so it is safe on updatenight.com: it opens
// one thread signed out at 1440 and 390, light and dark, and checks the
// "Replies" heading and count, the reply list, Top / Newest (Newest goes in
// the address, Back returns to Top), and a folded "View N more" group that
// opens in place. THREAD is the page, e.g. /posts/<id> or /news/<id>; without
// it the news story with the most replies of the newest 60 is used.
//
// PHASE=signin, seed and cleanup write (a test post, replies, answers, then
// their deletion). They refuse to run on updatenight.com: no test posts on
// prod. Use them on a preview or local copy with BASE and API set.
//
// Run (needs `playwright` and its Chromium):
//   BASE=https://updatenight.com LIVE_OUT=/tmp/shots node apps/web/e2e/replies.live.mjs
// The password for signin is read from CRED_FILE and never printed.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { chromium } from "playwright";

const BASE = (process.env.BASE ?? "https://updatenight.com").replace(/\/$/, "");
const API = (
	process.env.API ??
	(new URL(BASE).hostname === "updatenight.com"
		? "https://api.updatenight.com"
		: BASE)
).replace(/\/$/, "");
const DIR = process.env.WORK ?? "/tmp/un-replies";
const OUT = process.env.LIVE_OUT ?? `${DIR}/shots`;
const STATE = `${DIR}/state.json`;
const IDS = `${DIR}/ids.json`;
const PHASE = process.env.PHASE ?? "read";
const WRITES = new Set(["signin", "seed", "cleanup"]);
const MORE = /^View \d+ more repl(y|ies)$/;
const REPLIES = /^Replies/;
const EMAIL = /\*\*Email\*\*:\s*`([^`]+)`/;
const PASSWORD = /\*\*Password\*\*:\s*`([^`]+)`/;
const SEEDED = "Testing replies on Update Night.";

const host = new URL(BASE).hostname;
if (
	WRITES.has(PHASE) &&
	(host === "updatenight.com" || host.endsWith(".updatenight.com"))
) {
	console.error(`PHASE=${PHASE} writes; it never runs on ${host}.`);
	process.exit(2);
}
mkdirSync(OUT, { recursive: true });

const browser = await chromium.launch({
	headless: process.env.HEADED !== "1",
});

async function signIn() {
	const text = readFileSync(process.env.CRED_FILE, "utf8");
	const email = text.match(EMAIL)?.[1];
	const password = text.match(PASSWORD)?.[1];
	if (!(email && password)) {
		throw new Error("no email or password in the file");
	}
	const context = await browser.newContext();
	const page = await context.newPage();
	await page.goto(`${BASE}/login`, { timeout: 60_000, waitUntil: "load" });
	await page.getByPlaceholder("Email").fill(email);
	await page.getByPlaceholder("Password").fill(password);
	await page.getByRole("button", { name: "Sign in" }).click();
	await page.waitForTimeout(3000);
	const me = await page.evaluate(async () => {
		const r = await fetch("/api/auth/get-session", { credentials: "include" });
		const body = await r.json().catch(() => null);
		return { ok: Boolean(body?.user), status: r.status };
	});
	console.log("session", JSON.stringify(me));
	if (me.ok) {
		await context.storageState({ path: STATE });
	}
	await context.close();
}

async function send(page, method, path, body) {
	return await page.evaluate(
		async (request) => {
			const r = await fetch(request.path, {
				body: request.body ? JSON.stringify(request.body) : undefined,
				credentials: "include",
				headers: request.body ? { "Content-Type": "application/json" } : {},
				method: request.method,
			});
			const text = await r.text();
			let json = null;
			try {
				json = JSON.parse(text);
			} catch {
				json = null;
			}
			return { json, status: r.status, text: text.slice(0, 200) };
		},
		{ body, method, path }
	);
}

async function signedIn() {
	const context = await browser.newContext({ storageState: STATE });
	const page = await context.newPage();
	await page.goto(`${BASE}/about-us`, { waitUntil: "domcontentloaded" });
	return { context, page };
}

async function seed() {
	const { context, page } = await signedIn();
	const ids = [];
	async function make(body, replyToId) {
		const r = await send(page, "POST", `${API}/api/community/feed`, {
			body,
			...(replyToId ? { replyToId } : {}),
		});
		if (r.status !== 201) {
			throw new Error(`post ${r.status} ${r.text}`);
		}
		ids.push(r.json.id);
		writeFileSync(IDS, JSON.stringify(ids));
		return r.json.id;
	}
	const post = await make(`${SEEDED} This post goes away in a few minutes.`);
	const first = await make("A first reply, the top reply in the feed.", post);
	await page.waitForTimeout(1200);
	await make("A second reply, newer than the first.", post);
	const answer = await make("An answer to the first reply.", first);
	await make("An answer to that answer, so it says who it replies to.", answer);
	await make("One more answer, folded until you open it.", first);
	console.log(`THREAD=/posts/${post}`);
	await context.close();
}

async function cleanup() {
	if (!existsSync(IDS)) {
		console.log("nothing to delete");
		return;
	}
	const ids = JSON.parse(readFileSync(IDS, "utf8"));
	const { context, page } = await signedIn();
	// Replies first, then the post.
	for (const id of [...ids].reverse()) {
		const r = await send(page, "DELETE", `${API}/api/community/posts/${id}`);
		console.log("delete", id, r.status);
	}
	await context.close();
}

/** The news story with the most replies of the newest 60, else the newest. */
async function busiestStory() {
	const news = await (await fetch(`${API}/api/news?limit=60`)).json();
	const ids = (news.items ?? []).map((item) => `news:${item._id}`);
	if (ids.length === 0) {
		throw new Error("no news stories to check");
	}
	const counts = await (
		await fetch(`${API}/api/community/items/reactions?ids=${ids.join(",")}`)
	).json();
	let best = ids[0];
	let most = -1;
	for (const id of ids) {
		const replies = counts.items?.[id]?.replyCount ?? 0;
		if (replies > most) {
			best = id;
			most = replies;
		}
	}
	return `/news/${best.slice("news:".length)}`;
}

const VIEWPORTS = {
	390: {
		hasTouch: true,
		isMobile: true,
		viewport: { height: 844, width: 390 },
	},
	1440: { viewport: { height: 900, width: 1440 } },
};

async function replyTexts(page) {
	return await page.locator('ol[aria-label="Replies"] > li').allInnerTexts();
}

async function checkThread(page, thread, tag, checks) {
	const problems = [];
	page.on("pageerror", (error) =>
		problems.push(`page error: ${error.message}`)
	);
	page.on("response", (response) => {
		const url = new URL(response.url());
		if (
			response.status() >= 500 ||
			(response.status() >= 400 && url.pathname.includes("/replies"))
		) {
			problems.push(`${response.status()} ${url.pathname}`);
		}
	});
	await page.goto(`${BASE}${thread}`, { timeout: 60_000, waitUntil: "load" });
	const heading = page.getByRole("heading", { name: REPLIES });
	await heading.first().waitFor({ timeout: 30_000 });
	await page.waitForTimeout(1200);
	const replies = await replyTexts(page);
	checks.push([
		tag,
		"heading",
		(await heading.first().innerText()).replace(/\s+/g, " "),
	]);
	checks.push([tag, "direct replies shown", replies.length]);
	await page.screenshot({
		fullPage: true,
		path: `${OUT}/thread-top-${tag}.png`,
	});

	const more = page.getByRole("button", { name: MORE });
	if ((await more.count()) > 0) {
		await more.first().click();
		await page
			.getByRole("button", { name: "Hide replies" })
			.first()
			.waitFor({ timeout: 15_000 });
		checks.push([tag, "folded group opens in place", true]);
		await page.screenshot({
			fullPage: true,
			path: `${OUT}/thread-opened-${tag}.png`,
		});
	} else {
		checks.push([tag, "folded group", "none on this thread"]);
	}

	const newest = page.getByRole("link", { exact: true, name: "Newest" });
	if ((await newest.count()) > 0) {
		await newest.first().click();
		await page.waitForURL((url) => url.searchParams.get("sort") === "newest", {
			timeout: 15_000,
		});
		await page.waitForTimeout(1200);
		checks.push([tag, "newest in the address", new URL(page.url()).search]);
		await page.screenshot({
			fullPage: true,
			path: `${OUT}/thread-newest-${tag}.png`,
		});
		await page.goBack();
		await page.waitForTimeout(1500);
		const back = await replyTexts(page);
		checks.push([
			tag,
			"back returns to Top",
			new URL(page.url()).search === "" && back[0] === replies[0],
		]);
	} else {
		checks.push([
			tag,
			"Top / Newest",
			replies.length > 1 ? "MISSING" : "hidden, under 2 replies",
		]);
	}
	checks.push([tag, "problems", problems.length === 0 ? "none" : problems]);
}

async function read() {
	const thread = process.env.THREAD ?? (await busiestStory());
	console.log("thread", `${BASE}${thread}`);
	const checks = [];
	for (const [size, options] of Object.entries(VIEWPORTS)) {
		for (const theme of ["light", "dark"]) {
			const context = await browser.newContext({
				...options,
				colorScheme: theme,
			});
			await context.addInitScript((value) => {
				try {
					localStorage.setItem("theme", value);
				} catch {
					// Storage off: the system theme stands.
				}
			}, theme);
			await checkThread(
				await context.newPage(),
				thread,
				`${size}-${theme}`,
				checks
			);
			await context.close();
		}
	}
	for (const line of checks) {
		console.log("check", JSON.stringify(line));
	}
}

const PHASES = { cleanup, read, seed, signin: signIn };
try {
	const run = PHASES[PHASE];
	if (!run) {
		throw new Error(`PHASE must be one of ${Object.keys(PHASES).join(", ")}`);
	}
	await run();
} finally {
	await browser.close();
}
