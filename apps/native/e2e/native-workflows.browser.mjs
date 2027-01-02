import assert from "node:assert/strict";
import { after, before, describe, it } from "node:test";
import { faultSteps } from "./faults.steps.mjs";
import {
	followExternalUrl,
	lastExactText,
	openNativePage,
	seedNewsItem,
	seedPost,
	startNativeFixture,
	stopNativeFixture,
	webUrl,
} from "./native-workflows.fixture.mjs";
import { articlePost, photoPost, servePhotos } from "./post-media.fixture.mjs";
import { reactionSteps } from "./reactions.steps.mjs";
import { APP_CODE, RECOVERY_CODE } from "./sign-in-steps.fixture.mjs";

// SITE_URL of lib/site.ts, which this plain script cannot import.
const SITE_URL = "https://app.updatenight.com";

before(startNativeFixture);

after(stopNativeFixture);

function requested(fixture, pathname, check = () => true) {
	return fixture.requests.some(
		(request) => request.pathname === pathname && check(request),
	);
}

async function screenText(page) {
	return (await page.locator("body").innerText()).slice(0, 1200);
}

describe("native app browser workflows", () => {
	it("shows posts and news on Home, keeps the sort in the address, and opens both", async () => {
		const { context, page, fixture, pageErrors } = await openNativePage();
		try {
			try {
				await page.getByText(seedPost.body, { exact: true }).waitFor();
			} catch {
				throw new Error(
					`Home did not render the feed. API requests: ${JSON.stringify(fixture.requests)}. Screen: ${await screenText(page)}`,
				);
			}
			await page.getByText(seedNewsItem.title, { exact: true }).waitFor();
			assert.ok(
				requested(
					fixture,
					"/api/community/items/reactions",
					(request) =>
						new URLSearchParams(request.search).get("ids") ===
						`news:${seedNewsItem._id}`,
				),
				"Home should load likes for its news stories",
			);

			await page.getByText("Trending", { exact: true }).click();
			await page.waitForURL(/sort=trending/);
			assert.ok(
				requested(
					fixture,
					"/api/community/feed",
					(request) =>
						new URLSearchParams(request.search).get("sort") === "trending",
				),
				"Trending should ask the feed for trending posts",
			);
			await page.reload({ waitUntil: "domcontentloaded" });
			await page.getByText(seedPost.body, { exact: true }).waitFor();
			assert.match(page.url(), /sort=trending/);

			await page.getByText(seedPost.body, { exact: true }).click();
			await page.waitForURL(new RegExp(`/post/${seedPost.id}$`));
			await page
				.getByText("Nice, how big was the speedup?", { exact: true })
				.waitFor();
			await page.goBack();
			await page.getByText(seedNewsItem.title, { exact: true }).click();
			await page.waitForURL(new RegExp(`/news/${seedNewsItem._id}$`));
			await lastExactText(page, seedNewsItem.title).waitFor();
			const host = new URL(seedNewsItem.sourceUrl).hostname.replace(/^www\./, "");
			const sourcePage = await followExternalUrl(
				context,
				page,
				seedNewsItem.sourceUrl,
				() => page.getByText(`Read at ${host}`, { exact: true }).click(),
			);
			assert.equal(sourcePage.url(), seedNewsItem.sourceUrl);
			if (sourcePage !== page) await sourcePage.close();
			assert.deepEqual(pageErrors, []);
		} finally {
			await context.close();
		}

		const empty = await openNativePage({ news: [], posts: [] });
		try {
			await empty.page.getByText("Nothing here yet", { exact: true }).waitFor();
			assert.deepEqual(empty.pageErrors, []);
		} finally {
			await empty.context.close();
		}
	});

	it("filters the Directory by kind, opens an entry, and comes back to the same list", async () => {
		const { context, page, fixture, pageErrors } = await openNativePage();
		try {
			await page.getByText("Directory", { exact: true }).last().click();
			try {
				await lastExactText(page, "Vector Search Kit").waitFor();
			} catch {
				throw new Error(
					`Directory did not render the tool fixture. API requests: ${JSON.stringify(fixture.requests)}. Screen: ${await screenText(page)}`,
				);
			}
			await page.getByText("Skills", { exact: true }).click();
			await lastExactText(page, "Review Assistant").waitFor();
			assert.ok(
				requested(
					fixture,
					"/api/entries",
					(request) =>
						new URLSearchParams(request.search).get("kind") === "skill",
				),
				"Skills should ask the catalog for skills",
			);
			await page.waitForURL(/kind=skill/);

			await lastExactText(page, "Review Assistant").click();
			await page.waitForURL(/\/entry\/skill\/review-assistant$/);
			await page
				.getByText("Inspect a change and explain concrete regression risks.", {
					exact: true,
				})
				.waitFor();
			assert.ok(requested(fixture, "/api/entries/skill/review-assistant"));

			await page.goBack();
			await page.waitForURL(/kind=skill/);
			await lastExactText(page, "Review Assistant").waitFor();
			assert.deepEqual(pageErrors, []);
		} finally {
			await context.close();
		}
	});

	it("searches tools and posts, shows a no-results state, and opens a result", async () => {
		const { context, page, fixture, pageErrors } = await openNativePage();
		try {
			await page.getByText("Search", { exact: true }).last().click();
			const search = page.getByPlaceholder("Search tools, skills, MCP and posts");
			await search.fill("catalog");
			await search.press("Enter");
			await page.waitForURL(/q=catalog/);
			try {
				await lastExactText(page, "Vector Search Kit").waitFor();
			} catch {
				throw new Error(
					`Search did not render results. API requests: ${JSON.stringify(fixture.requests)}. Screen: ${await screenText(page)}`,
				);
			}
			await lastExactText(page, "MCP Bridge").waitFor();
			assert.ok(
				fixture.requests.some(
					(request) =>
						request.pathname === "/api/search" &&
						request.payload?.q === "catalog",
				),
			);

			await search.fill("nothing matches");
			await search.press("Enter");
			await page
				.getByText('Nothing found for "nothing matches"', { exact: true })
				.waitFor();

			await search.fill("vector index");
			await search.press("Enter");
			await lastExactText(page, seedPost.body).waitFor();
			assert.ok(requested(fixture, "/api/community/quick-search"));

			await search.fill("catalog");
			await search.press("Enter");
			await lastExactText(page, "Vector Search Kit").click();
			await page.waitForURL(/\/entry\/tool\/vector-search-kit$/);
			await page
				.getByText("Index documents and retrieve relevant results.", {
					exact: true,
				})
				.waitFor();
			await page.goBack();
			await page.waitForURL(/q=catalog/);
			await lastExactText(page, "Vector Search Kit").waitFor();
			assert.deepEqual(pageErrors, []);
		} finally {
			await context.close();
		}
	});

	it("says a removed post is gone, with a way home", async () => {
		const { context, page, pageErrors } = await openNativePage();
		try {
			await page.goto(`${webUrl}/post/none`, {
				waitUntil: "domcontentloaded",
			});
			await page
				.getByText("This is not here any more", { exact: true })
				.waitFor();
			await page.getByText("Go home", { exact: true }).click();
			await page
				.getByText(seedPost.body, { exact: true })
				.filter({ visible: true })
				.first()
				.waitFor();
			assert.deepEqual(pageErrors, []);
		} finally {
			await context.close();
		}
	});

	it("sends a guest to sign in on like, and shows plain words for a wrong password", async () => {
		const { context, page, fixture, pageErrors } = await openNativePage();
		try {
			await page.goto(`${webUrl}/news/${seedNewsItem._id}`, {
				waitUntil: "domcontentloaded",
			});
			await page.getByRole("button", { name: "Like this story" }).click();
			await page.waitForURL(/\/sign-in/);
			await page.getByPlaceholder("you@example.com").fill("builder@example.test");
			await page.getByPlaceholder("Your password").fill("wrong-password");
			await page.getByText("Sign in", { exact: true }).last().click();
			await page
				.getByText("The email or password is not right.", { exact: true })
				.waitFor();
			assert.equal(fixture.session, null);
			assert.equal(
				requested(fixture, `/api/community/items/news/${seedNewsItem._id}/like`),
				false,
				"a guest like should not reach the API",
			);
			assert.deepEqual(pageErrors, []);
		} finally {
			await context.close();
		}
	});

	it("shows the photos of a post and opens one, and opens an article on the website", async () => {
		const { context, page, pageErrors } = await openNativePage({
			posts: [photoPost, articlePost],
		});
		try {
			await servePhotos(context);
			await page.reload({ waitUntil: "domcontentloaded" });
			await page.getByText(photoPost.body, { exact: true }).waitFor();
			// The photo that is gone leaves its place to the others.
			const second = page.getByRole("button", { name: "Photo 2 of 2 from Ada Builder" });
			await second.waitFor();
			assert.equal(await page.getByRole("button", { name: "A photo that is gone" }).count(), 0);
			const box = await second.boundingBox();
			assert.ok(box && box.width > 100 && box.height > 100, "a photo should have a size");

			await second.click();
			await page.getByText("2 of 2", { exact: true }).waitFor();
			assert.equal(new URL(page.url()).pathname, "/", "a photo should not open the post");
			await page.getByRole("button", { name: "Close" }).click();
			await page.getByText("2 of 2", { exact: true }).waitFor({ state: "detached" });
			await page.getByRole("button", { name: "A blue lamp on a desk" }).click();
			await page.getByText("1 of 2", { exact: true }).waitFor();
			await page.getByText("A blue lamp on a desk", { exact: true }).waitFor();
			await page.getByRole("button", { name: "Close" }).click();

			assert.equal(await page.getByText(articlePost.body, { exact: true }).count(), 0);
			await page.getByText("Article · 4 min read", { exact: true }).waitFor();
			const articleAddress = `${SITE_URL}/articles/${articlePost.id}`;
			const article = await followExternalUrl(context, page, articleAddress, () =>
				page.getByText(articlePost.article.title, { exact: true }).click(),
			);
			assert.equal(article.url(), articleAddress);
			assert.deepEqual(pageErrors, []);
		} finally {
			await context.close();
		}
	});

	it("asks for the second step of a sign-in and takes both kinds of code", async () => {
		for (const way of ["app", "recovery"]) {
			const { context, page, fixture, pageErrors } = await openNativePage({ secondStep: true });
			try {
				await page.goto(`${webUrl}/sign-in`, { waitUntil: "domcontentloaded" });
				const signIn = async () => {
					await page.getByPlaceholder("you@example.com").fill("builder@example.test");
					await page.getByPlaceholder("Your password").fill("right-password");
					await page.getByText("Sign in", { exact: true }).last().click();
					await page.getByText("Confirm it is you", { exact: true }).waitFor();
				};
				await signIn();
				if (way === "app") {
					await page.getByText("Start again", { exact: true }).click();
					await signIn();
					const code = page.getByPlaceholder("123456");
					await code.fill("111 111");
					await page
						.getByText("That code is not right. Check the app and try again.", { exact: true })
						.waitFor();
					assert.equal(await code.inputValue(), "");
					await code.fill(APP_CODE);
				} else {
					await page.getByText("Use a recovery code", { exact: true }).click();
					await page.getByPlaceholder("One of the codes you saved").fill(RECOVERY_CODE);
					await page.getByText("Confirm", { exact: true }).click();
				}
				await page.getByText("Confirm it is you", { exact: true }).waitFor({ state: "detached" });
				assert.ok(fixture.session, "the right code should sign in");
				assert.deepEqual(pageErrors, []);
			} finally {
				await context.close();
			}
		}
	});

	it("creates an account, shows the profile, and signs out", async () => {
		const { context, page, fixture, pageErrors } = await openNativePage();
		try {
			await page.getByText("Profile", { exact: true }).last().click();
			await page.getByText("Create account", { exact: true }).click();
			await page.waitForURL(/mode=sign-up/);
			await page.getByPlaceholder("Your name").fill("New Native Builder");
			await page
				.getByPlaceholder("you@example.com")
				.fill("new.native@example.test");
			await page
				.getByPlaceholder("At least 8 characters")
				.fill("secure-password-123");
			await page.getByText("Create account", { exact: true }).last().click();
			await page.getByText("New Native Builder", { exact: true }).first().waitFor();
			const signup = fixture.requests.find(
				(request) => request.pathname === "/api/auth/sign-up/email",
			);
			assert.equal(signup?.payload?.name, "New Native Builder");
			assert.equal(signup?.payload?.email, "new.native@example.test");
			assert.equal(
				await page.getByText("new.native@example.test", { exact: true }).count(),
				0,
				"the profile should not show the email",
			);

			const accountPage = await followExternalUrl(
				context,
				page,
				`${SITE_URL}/account`,
				() => page.getByText("Account settings", { exact: true }).click(),
			);
			assert.equal(accountPage.url(), `${SITE_URL}/account`);
			if (accountPage !== page) await accountPage.close();

			await page.getByText("Sign out", { exact: true }).click();
			await page.getByText("Create account", { exact: true }).waitFor();
			assert.equal(fixture.session, null);
			assert.ok(requested(fixture, "/api/auth/sign-out"));
			assert.deepEqual(pageErrors, []);
		} finally {
			await context.close();
		}
	});

	it("saves an entry to the library and lists it under Saved", async () => {
		const { context, page, fixture, pageErrors } = await openNativePage({
			signedIn: true,
		});
		try {
			await page.goto(`${webUrl}/entry/tool/vector-search-kit`, {
				waitUntil: "domcontentloaded",
			});
			await page.getByText("Save", { exact: true }).click();
			await page
				.getByText("Saved", { exact: true })
				.filter({ visible: true })
				.first()
				.waitFor();
			assert.deepEqual(fixture.saves, ["tool-vector-search"]);

			await page.goto(`${webUrl}/saved`, { waitUntil: "domcontentloaded" });
			await lastExactText(page, "Vector Search Kit").waitFor();
			assert.deepEqual(pageErrors, []);
		} finally {
			await context.close();
		}
	});

	it("switches the app to dark and back from Profile", async () => {
		const { context, page, pageErrors } = await openNativePage();
		try {
			const surface = () =>
				page.evaluate(() => {
					let current = [...document.querySelectorAll("*")].find(
						(element) => element.textContent?.trim() === "Appearance",
					);
					while (
						current &&
						getComputedStyle(current).backgroundColor === "rgba(0, 0, 0, 0)"
					) {
						current = current.parentElement;
					}
					return current ? getComputedStyle(current).backgroundColor : "";
				});
			await page.getByText("Profile", { exact: true }).last().click();
			await page.getByText("Appearance", { exact: true }).first().waitFor();
			const light = await surface();
			assert.notEqual(light, "");
			await page.getByRole("tab", { name: "Dark" }).click();
			await page.waitForFunction(
				(before) => {
					let current = [...document.querySelectorAll("*")].find(
						(element) => element.textContent?.trim() === "Appearance",
					);
					while (
						current &&
						getComputedStyle(current).backgroundColor === "rgba(0, 0, 0, 0)"
					) {
						current = current.parentElement;
					}
					return (
						current && getComputedStyle(current).backgroundColor !== before
					);
				},
				light,
			);
			await page.getByRole("tab", { name: "Light" }).click();
			await page.waitForFunction(
				(before) => {
					let current = [...document.querySelectorAll("*")].find(
						(element) => element.textContent?.trim() === "Appearance",
					);
					while (
						current &&
						getComputedStyle(current).backgroundColor === "rgba(0, 0, 0, 0)"
					) {
						current = current.parentElement;
					}
					return (
						current && getComputedStyle(current).backgroundColor === before
					);
				},
				light,
			);
			assert.deepEqual(pageErrors, []);
		} finally {
			await context.close();
		}
	});

	reactionSteps();
	faultSteps();
});
