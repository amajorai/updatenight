import assert from "node:assert/strict";
import { after, before, describe, it } from "node:test";
import {
	followExternalUrl,
	lastExactText,
	openNativePage,
	seedNewsItem,
	startNativeFixture,
	stopNativeFixture,
	webUrl,
} from "./native-workflows.fixture.mjs";

// SITE_URL of lib/site.ts, which this plain script cannot import.
const SITE_URL = "https://app.updatenight.com";

before(startNativeFixture);

after(stopNativeFixture);

describe("native app browser workflows", () => {
	it("filters Explore by kind, opens entry details, and returns to Explore", async () => {
		const { context, page, fixture, pageErrors } = await openNativePage();
		try {
			await page.getByText("Explore", { exact: true }).last().click();
			await page.getByPlaceholder("Search tools...").waitFor();
			try {
				await lastExactText(page, "Vector Search Kit").waitFor();
			} catch {
				throw new Error(
					`Explore did not render the tool fixture. API requests: ${JSON.stringify(fixture.requests)}. Screen: ${(await page.locator("body").innerText()).slice(0, 1200)}`,
				);
			}

			await page.getByText("Skills", { exact: true }).click();
			await page.getByPlaceholder("Search skills...").waitFor();
			await lastExactText(page, "Review Assistant").waitFor();
			assert.ok(
				fixture.requests.some(
					(request) =>
						request.method === "GET" &&
						request.pathname === "/api/entries" &&
						new URLSearchParams(request.search).get("kind") === "skill",
					),
				"switching to Skills should request skills from the catalog API",
			);

			const reviewResult = lastExactText(page, "Review Assistant");
			await reviewResult.scrollIntoViewIfNeeded();
			const reviewHitTest = await page.evaluate((text) => {
				const target = [...document.querySelectorAll('[dir="auto"]')]
					.filter((element) => element.textContent?.trim() === text)
					.at(-1);
				if (!target) return { found: false };
				const rect = target.getBoundingClientRect();
				const hit = document.elementFromPoint(
					rect.left + rect.width / 2,
					rect.top + rect.height / 2,
				);
				const describe = (element) =>
					element && {
						ariaLabel: element.getAttribute("aria-label"),
						className: String(element.className).slice(0, 180),
						role: element.getAttribute("role"),
						tagName: element.tagName,
						text: element.textContent?.trim().slice(0, 80),
					};
				return {
					found: true,
					receivesPointer: hit === target || target.contains(hit),
					target: describe(target),
					hit: describe(hit),
				};
			}, "Review Assistant");
			if (process.env.NATIVE_EXPLORE_PROOF_PATH) {
				await page.screenshot({
					path: process.env.NATIVE_EXPLORE_PROOF_PATH,
					fullPage: true,
				});
			}
			assert.equal(
				reviewHitTest.receivesPointer,
				true,
				`Explore result is covered at its click point: ${JSON.stringify(reviewHitTest)}`,
			);
			await reviewResult.click();
			await page.waitForURL(/\/entry\/skill\/review-assistant$/);
			await lastExactText(page, "Review Assistant").waitFor();
			await page.getByText("Inspect a change and explain concrete regression risks.", { exact: true }).waitFor();
			await page.getByText("Categories", { exact: true }).waitFor();
			assert.equal(
				fixture.requests.some(
					(request) => request.pathname === "/api/entries/skill/review-assistant",
				),
				true,
			);

			await page.getByRole("button", { name: "Back", exact: true }).click();
			await page.getByPlaceholder("Search skills...").waitFor();
			await lastExactText(page, "Review Assistant").waitFor();
			assert.deepEqual(pageErrors, []);
		} finally {
			await context.close();
		}
	});

	it("renders Feed news and trending results, opens a detail, and follows the news source", async () => {
		const { context, page, fixture, pageErrors } = await openNativePage();
		try {
			await page.getByText("Trending", { exact: true }).waitFor();
			await page.getByText("Latest News", { exact: true }).waitFor();
			await page.getByText(seedNewsItem.title, { exact: true }).waitFor();
			await page.getByText(seedNewsItem.summary, { exact: true }).waitFor();
			await page.getByText(seedNewsItem.whyItMatters, { exact: true }).waitFor();
			assert.ok(
				fixture.requests.some(
					(request) =>
						request.pathname === "/api/news" &&
						new URLSearchParams(request.search).get("days") === "7" &&
						new URLSearchParams(request.search).get("limit") === "10",
				),
				"Feed should request the latest week of news",
			);
			assert.ok(
				fixture.requests.some(
					(request) =>
						request.pathname === "/api/entries" &&
						new URLSearchParams(request.search).get("limit") === "12",
				),
				"Feed should load trending catalog entries",
			);

			await page.getByText("Vector Search Kit", { exact: true }).first().click();
			await page.waitForURL(/\/entry\/tool\/vector-search-kit$/);
			await page.getByText("Index documents and retrieve relevant results.", { exact: true }).waitFor();
			await page.getByRole("button", { name: "Back", exact: true }).click();
			await page.getByText(seedNewsItem.title, { exact: true }).scrollIntoViewIfNeeded();

			const sourcePage = await followExternalUrl(
				context,
				page,
				seedNewsItem.sourceUrl,
				() => page.getByText(seedNewsItem.title, { exact: true }).click(),
			);
			assert.equal(sourcePage.url(), seedNewsItem.sourceUrl);
			if (sourcePage !== page) await sourcePage.close();
			assert.deepEqual(pageErrors, []);
		} finally {
			await context.close();
		}

		const emptyFeed = await openNativePage({ news: [] });
		try {
			await emptyFeed.page.getByText("No news yet. News shared by the community shows up here.", { exact: true }).waitFor();
			assert.deepEqual(emptyFeed.pageErrors, []);
		} finally {
			await emptyFeed.context.close();
		}
	});

	it("searches, filters results, shows an empty result state, and opens a result", async () => {
		const { context, page, fixture, pageErrors } = await openNativePage();
		try {
			await page.getByText("Search", { exact: true }).last().click();
			await page.getByText("AI-Powered Search", { exact: true }).waitFor();
			const search = page.getByPlaceholder("Search AI tools, skills, MCP...");
			const searchButton = page.getByRole("button", { name: "Search", exact: true });
			await search.fill("x");
			assert.equal(await searchButton.isDisabled(), true);
			await search.fill("catalog");
			await searchButton.click();
			try {
				await page.getByText('3 results for "catalog"', { exact: true }).waitFor();
			} catch {
				throw new Error(
					`Search did not render results. API requests: ${JSON.stringify(fixture.requests)}. Screen: ${(await page.locator("body").innerText()).slice(0, 1200)}`,
				);
			}
			await lastExactText(page, "Vector Search Kit").waitFor();
			await lastExactText(page, "Review Assistant").waitFor();
			await lastExactText(page, "MCP Bridge").waitFor();

			await page.getByText("Tools", { exact: true }).click();
			await page.getByText('1 result for "catalog"', { exact: true }).waitFor();
			await lastExactText(page, "Vector Search Kit").waitFor();
			assert.ok(
				fixture.requests.some(
					(request) =>
						request.pathname === "/api/search" &&
						request.payload?.q === "catalog" &&
						request.payload?.kind === "tool",
					),
				"the kind chip should re-run search with the selected kind",
			);

			await search.fill("nothing matches");
			await searchButton.click();
			await page.getByText('No results found for "nothing matches"', { exact: true }).waitFor();

			await search.fill("catalog");
			await searchButton.click();
			await page.getByText('1 result for "catalog"', { exact: true }).waitFor();
			await lastExactText(page, "Vector Search Kit").click();
			await page.waitForURL(/\/entry\/tool\/vector-search-kit$/);
			await lastExactText(page, "Vector Search Kit").waitFor();
			await page.getByText("Index documents and retrieve relevant results.", { exact: true }).waitFor();
			await page.getByRole("button", { name: "Visit Website" }).waitFor();
			assert.ok(
				fixture.requests.some(
					(request) => request.pathname === "/api/entries/tool/vector-search-kit",
				),
			);
			await page.getByRole("button", { name: "Back", exact: true }).click();
			await page.getByPlaceholder("Search AI tools, skills, MCP...").waitFor();
			await lastExactText(page, "Vector Search Kit").waitFor();
			assert.deepEqual(pageErrors, []);
		} finally {
			await context.close();
		}
	});

	it("shows the search quota state and opens the plan page", async () => {
		const { context, page, fixture, pageErrors } = await openNativePage({
			searchQuotaReached: true,
		});
		try {
			await page.getByText("Search", { exact: true }).last().click();
			const search = page.getByPlaceholder("Search AI tools, skills, MCP...");
			await search.fill("catalog");
			await page.getByRole("button", { name: "Search", exact: true }).click();
			await page.getByText("Search Quota Reached", { exact: true }).waitFor();
			await page.getByText("You've used your weekly search quota. Upgrade for more searches.", { exact: true }).waitFor();
			assert.ok(
				fixture.requests.some(
					(request) => request.pathname === "/api/search" && request.payload?.q === "catalog",
				),
				"the quota notice should follow a real search request",
			);

			const pricingPage = await followExternalUrl(
				context,
				page,
				`${SITE_URL}/pricing`,
				() => page.getByRole("button", { name: "Upgrade Plan", exact: true }).click(),
			);
			assert.equal(pricingPage.url(), `${SITE_URL}/pricing`);
			if (pricingPage !== page) await pricingPage.close();
			assert.deepEqual(pageErrors, []);
		} finally {
			await context.close();
		}
	});

	it("streams an AI answer and displays the connection error state", async () => {
		const { context, page, fixture, pageErrors } = await openNativePage({ signedIn: true });
		try {
			await page.goto(`${webUrl}/ai`, { waitUntil: "domcontentloaded" });
			await page.getByText("Ask me anything to get started", { exact: true }).waitFor();
			const composer = page.getByPlaceholder("Type a message...");
			await composer.fill("Find vector search tools");
			await composer.press("Enter");
			await page.getByText("The matching vector tools are ready.", { exact: true }).waitFor();
			await page.getByText("Thinking...", { exact: true }).waitFor({ state: "detached" });
			assert.equal(await composer.isEditable(), true, "the composer should be usable after the stream finishes");
			await page.getByRole("progressbar").waitFor({ state: "detached" });
			if (process.env.NATIVE_AI_SUCCESS_PROOF_PATH) {
				await page.screenshot({
					path: process.env.NATIVE_AI_SUCCESS_PROOF_PATH,
					fullPage: true,
				});
			}
			assert.equal(
				fixture.aiRequests[0]?.messages?.at(-1)?.parts?.[0]?.text,
				"Find vector search tools",
			);

			fixture.chatFailure = true;
			await composer.fill("Try the service again");
			await composer.press("Enter");
			await page.getByText("Please check your connection and try again.", { exact: true }).waitFor();
			const inlineError = page.getByText("AI service unavailable", { exact: true }).first();
			await inlineError.waitFor();
			const errorToast = page.getByRole("button", { name: /AI service unavailable/ });
			await errorToast.waitFor();
			assert.match(await errorToast.innerText(), /AI service unavailable/);
			assert.equal(
				await inlineError.evaluate((element) => Boolean(element.closest('button, [role="button"]'))),
				false,
				"the inline error and toast should be separate user-visible elements",
			);
			assert.equal(fixture.aiRequests.length, 2);
			assert.equal(await page.getByText(/\{"message":/).count(), 0);
			if (process.env.NATIVE_AI_ERROR_PROOF_PATH) {
				await page.screenshot({
					path: process.env.NATIVE_AI_ERROR_PROOF_PATH,
					fullPage: true,
				});
			}
			assert.deepEqual(pageErrors, []);
		} finally {
			await context.close();
		}
	});

	it("theme toggle changes the rendered app palette and toggles back", async () => {
		const { context, page, pageErrors } = await openNativePage();
		try {
			const initialColors = await page.evaluate(() => {
				const trending = [...document.querySelectorAll("*")].find(
					(element) => element.textContent?.trim() === "Trending",
				);
				let current = trending;
				while (current && getComputedStyle(current).backgroundColor === "rgba(0, 0, 0, 0)") {
					current = current.parentElement;
				}
				return current ? getComputedStyle(current).backgroundColor : "transparent";
			});
			assert.notEqual(initialColors, "transparent", "the app surface should have a rendered background");
			if (process.env.NATIVE_E2E_PROOF_PATH) {
				await page.screenshot({
					path: process.env.NATIVE_E2E_PROOF_PATH,
					fullPage: true,
				});
			}

			const themeToggle = page.getByRole("button", {
				name: "Switch to dark theme",
				exact: true,
			});
			await themeToggle.click();
			await page.waitForFunction((initial) => {
				const trending = [...document.querySelectorAll("*")].find(
					(element) => element.textContent?.trim() === "Trending",
				);
				let current = trending;
				while (current && getComputedStyle(current).backgroundColor === "rgba(0, 0, 0, 0)") {
					current = current.parentElement;
				}
				return current && getComputedStyle(current).backgroundColor !== initial;
			}, initialColors);
			await page.getByRole("button", { name: "Switch to light theme", exact: true }).waitFor();
			const darkColors = await page.evaluate(() => {
				const trending = [...document.querySelectorAll("*")].find(
					(element) => element.textContent?.trim() === "Trending",
				);
				let current = trending;
				while (current && getComputedStyle(current).backgroundColor === "rgba(0, 0, 0, 0)") {
					current = current.parentElement;
				}
				return current ? getComputedStyle(current).backgroundColor : "transparent";
			});
			await page.getByRole("button", { name: "Switch to light theme", exact: true }).click();
			await page.waitForFunction((dark) => {
				const trending = [...document.querySelectorAll("*")].find(
					(element) => element.textContent?.trim() === "Trending",
				);
				let current = trending;
				while (current && getComputedStyle(current).backgroundColor === "rgba(0, 0, 0, 0)") {
					current = current.parentElement;
				}
				return current && getComputedStyle(current).backgroundColor !== dark;
			}, darkColors);
			await page.getByRole("button", { name: "Switch to dark theme", exact: true }).waitFor();
			const lightColors = await page.evaluate(() => {
				const trending = [...document.querySelectorAll("*")].find(
					(element) => element.textContent?.trim() === "Trending",
				);
				let current = trending;
				while (current && getComputedStyle(current).backgroundColor === "rgba(0, 0, 0, 0)") {
					current = current.parentElement;
				}
				return current ? getComputedStyle(current).backgroundColor : "transparent";
			});
			assert.equal(lightColors, initialColors, "switching back should restore the starting palette");
			assert.equal(await page.getByText("Trending", { exact: true }).count(), 1);
			assert.deepEqual(pageErrors, []);
		} finally {
			await context.close();
		}
	});

	it("guest profile rejects invalid credentials and signed-in profile signs out", async () => {
		const guest = await openNativePage();
		try {
			await guest.page.getByText("Profile", { exact: true }).last().click();
			await guest.page.getByText("Welcome to Update Night", { exact: true }).waitFor();
			await guest.page.getByPlaceholder("email@example.com").first().fill("builder@example.test");
			await guest.page.getByPlaceholder("••••••••").first().fill("wrong-password");
			await guest.page.getByRole("button", { name: "Sign In", exact: true }).click();
			await guest.page.getByText("Invalid email or password", { exact: true }).first().waitFor();
			assert.equal(guest.fixture.session, null);
			assert.equal(await guest.page.getByText("Welcome to Update Night", { exact: true }).count(), 1);
			assert.deepEqual(guest.pageErrors, []);
		} finally {
			await guest.context.close();
		}

		const member = await openNativePage({ signedIn: true });
		try {
			await member.page.getByText("Profile", { exact: true }).last().click();
			await member.page.getByText("Native Test Builder", { exact: true }).waitFor();
			await lastExactText(member.page, "native@example.test").waitFor();
			await member.page.getByRole("button", { name: "Sign Out", exact: true }).click();
			await member.page.getByText("Welcome to Update Night", { exact: true }).waitFor();
			assert.equal(member.fixture.session, null);
			assert.ok(
				member.fixture.requests.some(
					(request) =>
						request.method === "POST" &&
						request.pathname === "/api/auth/sign-out",
				),
				"sign out should clear the server session",
			);
			assert.deepEqual(member.pageErrors, []);
		} finally {
			await member.context.close();
		}
	});

	it("creates an account and switches the profile to the signed-in account", async () => {
		const { context, page, fixture, pageErrors } = await openNativePage();
		try {
			await page.getByText("Profile", { exact: true }).last().click();
			await page.getByText("Welcome to Update Night", { exact: true }).waitFor();
			await page.getByPlaceholder("John Doe").fill("New Native Builder");
			await page.getByPlaceholder("email@example.com").last().fill("new.native@example.test");
			await page.getByPlaceholder("••••••••").last().fill("secure-password-123");
			await page.getByRole("button", { name: "Create Account", exact: true }).click();
			await page.getByText("New Native Builder", { exact: true }).waitFor();
			await page.getByText("new.native@example.test", { exact: true }).first().waitFor();
			assert.deepEqual(fixture.session?.user, {
				id: "user-native-e2e",
				name: "New Native Builder",
				email: "new.native@example.test",
				image: null,
				role: "user",
			});
			const signup = fixture.requests.find(
				(request) => request.pathname === "/api/auth/sign-up/email",
			);
			assert.deepEqual(signup?.payload, {
				name: "New Native Builder",
				email: "new.native@example.test",
				password: "secure-password-123",
			});
			assert.deepEqual(pageErrors, []);
		} finally {
			await context.close();
		}
	});

	it("opens web subscription management from the signed-in profile", async () => {
		const { context, page, fixture, pageErrors } = await openNativePage({ signedIn: true });
		try {
			await page.getByText("Profile", { exact: true }).last().click();
			await page.getByText("Native Test Builder", { exact: true }).waitFor();
			const accountPage = await followExternalUrl(
				context,
				page,
				`${SITE_URL}/account`,
				() => page.getByRole("button", { name: "Manage Subscription", exact: true }).click(),
			);
			assert.equal(accountPage.url(), `${SITE_URL}/account`);
			if (accountPage !== page) await accountPage.close();
			assert.ok(
				fixture.requests.some((request) => request.pathname === "/api/auth/get-session"),
				"subscription management should only be available for a loaded member session",
			);
			assert.deepEqual(pageErrors, []);
		} finally {
			await context.close();
		}
	});
});
