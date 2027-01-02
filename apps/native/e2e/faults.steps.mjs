// The app when something goes wrong: an answer that fails, comes late or never
// comes, and a person who is faster than the page. Step by step in the browser.

import assert from "node:assert/strict";
import { it } from "node:test";
import {
	followExternalUrl,
	lastExactText,
	openNativePage,
	seedPost,
	webUrl,
} from "./native-workflows.fixture.mjs";

// SITE_URL of lib/site.ts, which this plain script cannot import.
const SITE_URL = "https://app.updatenight.com";
const NO_CONNECTION =
	"Could not reach Update Night. Check your connection and try again.";
const SCREEN_HEIGHT = 844;
const lost = Symbol("no connection");
const broken = { body: { error: "Broken for the test" }, status: 500 };

const button = (page, name) => page.getByRole("button", { exact: true, name });
/** The tabs that are not in front stay in the page, so only what shows counts. */
const shown = (page, text) =>
	page.getByText(text, { exact: true }).filter({ visible: true }).first();
const tab = (page, name) => page.getByText(name, { exact: true }).last();

/**
 * Answers one address of the API: `{ body, status }`, `lost` for no connection
 * at all, or nothing to leave it to the fixture.
 */
function answer(page, pathname, give) {
	return page.route(
		(url) => url.pathname === pathname,
		async (route) => {
			const request = route.request();
			if (request.method() === "OPTIONS") {
				return route.fallback();
			}
			const said = await give(new URL(request.url()).searchParams);
			if (!said) {
				return route.fallback();
			}
			if (said === lost) {
				return route.abort("internetdisconnected");
			}
			return route.fulfill({
				body: JSON.stringify(said.body),
				contentType: "application/json",
				headers: {
					"access-control-allow-credentials": "true",
					"access-control-allow-origin": new URL(webUrl).origin,
				},
				status: said.status ?? 200,
			});
		},
	);
}

const sleep = (ms) => new Promise((done) => setTimeout(done, ms));

async function scrollTo(page, target) {
	await page.mouse.move(195, 500);
	for (let i = 0; i < 40; i++) {
		if (await target.isVisible()) {
			return;
		}
		await page.mouse.wheel(0, 1200);
		await page.waitForTimeout(150);
	}
	await target.waitFor();
}

async function withPage(options, steps) {
	const opened = await openNativePage(options);
	const logged = [];
	opened.page.on("console", (line) => {
		if (line.type() === "error") {
			logged.push(line.text().slice(0, 600));
		}
	});
	// In development Expo lays a box over the tabs for every logged error, also
	// for the colour library that cannot read oklch() in a browser.
	await opened.page.addStyleTag({ content: "#error-toast{display:none}" });
	try {
		await steps(opened);
		assert.deepEqual(opened.pageErrors, []);
	} catch (error) {
		console.error("Errors the page logged:", logged);
		throw error;
	} finally {
		await opened.context.close();
	}
}

const manyPosts = (from, count) =>
	Array.from({ length: count }, (_, at) => ({
		...seedPost,
		body: `Post number ${from + at}`,
		id: `post-many-${from + at}`,
	}));

const manyEntries = (kind, name) =>
	Array.from({ length: 24 }, (_, at) => ({
		_id: `${kind}-${at + 1}`,
		categories: [],
		kind,
		name: `${name} number ${at + 1}`,
		slug: `${kind}-${at + 1}`,
		status: "published",
		tagline: "One of many.",
		tags: [],
	}));

function signInSteps() {
	it("says what is wrong with the fields, not what the last try said", () =>
		withPage({}, async ({ page }) => {
			let connected = true;
			await answer(page, "/api/auth/sign-in/email", () =>
				connected ? null : lost,
			);
			await page.goto(`${webUrl}/sign-in`, { waitUntil: "domcontentloaded" });
			const email = page.getByPlaceholder("you@example.com");
			const send = () => tab(page, "Sign in").click();
			await email.fill("builder@example.test");
			await page.getByPlaceholder("Your password").fill("wrong-password");
			await send();
			const refused = shown(page, "The email or password is not right.");
			await refused.waitFor();
			await email.fill("");
			await send();
			await shown(page, "Enter your email").waitFor();
			// The old words fade out, so they can show for a moment longer.
			await refused.waitFor({ state: "detached" });

			await email.fill("builder@example.test");
			connected = false;
			await send();
			await shown(page, NO_CONNECTION).waitFor();
		}));

	it("shows a person's own likes and saves right after they sign in", () =>
		withPage({}, async ({ fixture, page }) => {
			await button(page, "Like this post").waitFor();
			await tab(page, "Saved").click();
			await shown(page, "Your saved tools").waitFor();
			await tab(page, "Profile").click();
			await shown(page, "Create account").click();
			await page.waitForURL(/mode=sign-up/);
			await page.getByPlaceholder("Your name").fill("New Native Builder");
			await page
				.getByPlaceholder("you@example.com")
				.fill("new.native@example.test");
			await page
				.getByPlaceholder("At least 8 characters")
				.fill("secure-password-123");
			// What the server answers to this person, and not to a guest.
			fixture.posts = [{ ...seedPost, liked: true }];
			fixture.saves = ["tool-vector-search"];
			await tab(page, "Create account").click();
			await shown(page, "New Native Builder").waitFor();
			await tab(page, "Home").click();
			await button(page, "Unlike: Like this post").waitFor();
			await tab(page, "Saved").click();
			await shown(page, "Vector Search Kit").waitFor();
		}));

	it("lets the person go on when signing out finds no connection", () =>
		withPage({ signedIn: true }, async ({ page }) => {
			let tried = false;
			await answer(page, "/api/auth/sign-out", () => {
				tried = true;
				return lost;
			});
			await tab(page, "Profile").click();
			await shown(page, "Sign out").click();
			for (let i = 0; i < 50 && !tried; i++) {
				await sleep(100);
			}
			assert.ok(tried, "signing out should ask the server");
			// A browser keeps its cookie then; a phone forgets the sign-in itself.
			await shown(page, "Sign out").waitFor();
			await tab(page, "Home").click();
			await shown(page, seedPost.body).waitFor();
		}));
}

function listSteps() {
	it("keeps the feed when its next page fails, and loads it on a tap", () =>
		withPage({}, async ({ page }) => {
			let fails = true;
			await answer(page, "/api/community/feed", (params) => {
				const nr = Number(params.get("page") ?? 1);
				if (nr > 1 && fails) {
					return broken;
				}
				return {
					body: {
						items: manyPosts((nr - 1) * 20 + 1, 20),
						limit: 20,
						page: nr,
						total: 40,
					},
				};
			});
			await page.reload({ waitUntil: "domcontentloaded" });
			await shown(page, "Post number 1").waitFor();
			const again = shown(page, "Could not load more. Tap to try again.");
			await scrollTo(page, again);
			await shown(page, "Post number 20").waitFor();
			fails = false;
			await again.click();
			await scrollTo(page, shown(page, "Post number 21"));
		}));

	it("keeps the replies when more of them fail, and shows none twice", () =>
		withPage({}, async ({ page }) => {
			let fails = true;
			const reply = (nr) => ({
				moreReplies: 0,
				post: {
					...seedPost,
					body: `Reply number ${nr}`,
					id: `reply-${nr}`,
					replyToId: seedPost.id,
					rootId: seedPost.id,
					type: "reply",
				},
				preview: [],
			});
			const replies = `/api/community/posts/${seedPost.id}/replies`;
			await answer(page, replies, (params) => {
				const nr = Number(params.get("page") ?? 1);
				if (nr > 1 && fails) {
					return broken;
				}
				// A new reply moved the last one of page 1 to page 2.
				const items = nr === 1 ? [reply(1), reply(2)] : [reply(2), reply(3)];
				return { body: { items, limit: 2, page: nr, total: 4 } };
			});
			await shown(page, seedPost.body).click();
			await shown(page, "Reply number 2").waitFor();
			await shown(page, "Show more replies").click();
			await shown(
				page,
				"Could not load more replies. Please try again.",
			).waitFor();
			await shown(page, "Reply number 1").waitFor();
			fails = false;
			await shown(page, "Show more replies").click();
			await shown(page, "Reply number 3").waitFor();
			assert.equal(
				await page.getByText("Reply number 2", { exact: true }).count(),
				1,
			);
		}));

	it("starts the skills at their top after the tools were scrolled", () =>
		withPage({}, async ({ page }) => {
			await answer(page, "/api/entries", (params) => {
				const kind = params.get("kind");
				const items = manyEntries(kind, kind === "skill" ? "Skill" : "Tool");
				return { body: { items, limit: 24, page: 1, pages: 1, total: 24 } };
			});
			await tab(page, "Directory").click();
			await shown(page, "Tool number 1").waitFor();
			await scrollTo(page, shown(page, "Tool number 24"));
			await shown(page, "Tool number 24").scrollIntoViewIfNeeded();
			await page.getByText("Skills", { exact: true }).click();
			const first = shown(page, "Skill number 1");
			await first.waitFor();
			const box = await first.boundingBox();
			assert.ok(
				box && box.y > 0 && box.y < SCREEN_HEIGHT / 2,
				`the first skill should be at the top: ${JSON.stringify(box)}`,
			);
		}));

	it("opens the component above a reply on the website", () =>
		withPage({}, async ({ context, page }) => {
			const path = "/libraries/quiet-ui/date-picker";
			await answer(page, `/api/community/posts/${seedPost.id}`, () => ({
				body: {
					ancestors: [],
					item: {
						kind: "component",
						path,
						target: { itemId: "component-1", itemType: "entry" },
						title: "Date Picker",
					},
					post: seedPost,
					replies: { items: [], limit: 20, page: 1, total: 0 },
				},
			}));
			await shown(page, seedPost.body).click();
			await shown(page, "Date Picker").waitFor();
			const opened = await followExternalUrl(
				context,
				page,
				`${SITE_URL}${path}`,
				() => shown(page, "Date Picker").click(),
			);
			assert.equal(opened.url(), `${SITE_URL}${path}`);
		}));
}

function searchSteps() {
	const field = (page) =>
		page.getByPlaceholder("Search tools, skills, MCP and posts");
	const nothing = (page) => page.getByText(/^Nothing found for/);

	it("says nothing was found only when both searches have answered", () =>
		withPage({}, async ({ fixture, page }) => {
			let letGo;
			const waiting = new Promise((done) => {
				letGo = done;
			});
			await answer(page, "/api/community/quick-search", async () => {
				await waiting;
				return null;
			});
			await tab(page, "Search").click();
			await field(page).fill("vector index");
			await field(page).press("Enter");
			for (let i = 0; i < 50; i++) {
				if (fixture.requests.some((one) => one.pathname === "/api/search")) {
					break;
				}
				await sleep(100);
			}
			// The directory has answered with nothing, the posts are on their way.
			await sleep(800);
			assert.equal(await nothing(page).count(), 0);
			letGo();
			await lastExactText(page, seedPost.body).waitFor();
		}));

	it("says which of the two searches failed, and asks only that one again", () =>
		withPage({}, async ({ page }) => {
			let fails = "/api/search";
			for (const path of ["/api/search", "/api/community/quick-search"]) {
				await answer(page, path, () => (fails === path ? broken : null));
			}
			await tab(page, "Search").click();
			await field(page).fill("vector index");
			await field(page).press("Enter");
			const again = shown(
				page,
				"Could not search the directory. Tap to try again.",
			);
			await again.waitFor();
			await shown(page, seedPost.body).waitFor();
			fails = "";
			await again.click();
			await again.waitFor({ state: "detached" });
			await shown(page, seedPost.body).waitFor();

			// Without one result, a failed search is not "nothing found".
			fails = "/api/community/quick-search";
			await field(page).fill("no such words");
			await field(page).press("Enter");
			await shown(page, "Try again").waitFor();
			assert.equal(await nothing(page).count(), 0);
			fails = "";
			await shown(page, "Try again").click();
			await shown(page, 'Nothing found for "no such words"').waitFor();
		}));

	it("does not put late search words on the page that opened", () =>
		withPage({}, async ({ page }) => {
			await tab(page, "Search").click();
			await field(page).fill("catalog");
			await field(page).press("Enter");
			const result = lastExactText(page, "Vector Search Kit");
			await result.waitFor();
			await field(page).fill("catalog kit");
			await result.click();
			await page.waitForURL(/\/entry\/tool\/vector-search-kit/);
			await sleep(900);
			assert.equal(new URL(page.url()).search, "");
			await shown(
				page,
				"Index documents and retrieve relevant results.",
			).waitFor();
		}));
}

/** Adds the tests of what can go wrong to the suite that calls it. */
export function faultSteps() {
	signInSteps();
	listSteps();
	searchSteps();
}
