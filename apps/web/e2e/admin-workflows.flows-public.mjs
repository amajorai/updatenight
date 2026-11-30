// Device code, AI chat, event guest, news, catalog detail, digest and search flows.

import assert from "node:assert/strict";
import { flow, pageForRole, webUrl } from "./admin-workflows.fixture.mjs";
import { waitForMockState } from "./admin-workflows.page-helpers.mjs";
import { seedCommunityEvent } from "./admin-workflows.seeds.mjs";
import { state } from "./admin-workflows.state.mjs";

export function registerPublicFlows() {
	flow(
		"verifies device codes and completes approve or deny actions",
		async () => {
			const page = await pageForRole("user");
			const deviceCalls = [];
			await page.route("**/api/auth/device**", async (route) => {
				const request = route.request();
				if (request.method() === "OPTIONS") {
					await route.fulfill({
						headers: {
							"Access-Control-Allow-Credentials": "true",
							"Access-Control-Allow-Headers": "content-type",
							"Access-Control-Allow-Methods": "GET,POST,OPTIONS",
							"Access-Control-Allow-Origin": webUrl,
						},
						status: 204,
					});
					return;
				}
				const requestUrl = new URL(request.url());
				const body = request.postDataJSON();
				deviceCalls.push({
					body,
					method: request.method(),
					pathname: requestUrl.pathname,
					userCode: requestUrl.searchParams.get("user_code"),
				});
				const isInvalidCode =
					requestUrl.searchParams.get("user_code") === "BADCODE";
				await route.fulfill({
					body: JSON.stringify(
						isInvalidCode
							? {
									code: "INVALID_USER_CODE",
									message: "Invalid or expired code",
								}
							: { ok: true }
					),
					headers: {
						"Access-Control-Allow-Credentials": "true",
						"Access-Control-Allow-Origin": webUrl,
						"Content-Type": "application/json",
					},
					status: isInvalidCode ? 400 : 200,
				});
			});

			await page.goto(`${webUrl}/device`, { waitUntil: "domcontentloaded" });
			await page.waitForLoadState("networkidle");
			await page
				.getByRole("heading", { name: "Device Authorization" })
				.waitFor();
			const codeInput = page.getByPlaceholder("ABCD-1234");
			await codeInput.fill("bad-code");
			await page.getByRole("button", { name: "Continue" }).click();
			await page.getByText("Invalid or expired code").waitFor();
			assert.equal(deviceCalls[0]?.userCode, "BADCODE");

			await codeInput.fill("abcd-1234");
			await page.getByRole("button", { name: "Continue" }).click();
			await page.waitForURL(`${webUrl}/device/approve?user_code=ABCD1234`);
			await page.getByRole("heading", { name: "Authorize Device" }).waitFor();
			assert.equal(deviceCalls[1]?.userCode, "ABCD1234");

			await page.getByRole("button", { name: "Deny" }).click();
			await page.waitForURL(`${webUrl}/`);
			assert.equal(deviceCalls[2]?.pathname.endsWith("/deny"), true);
			assert.equal(deviceCalls[2]?.body?.userCode, "ABCD1234");

			await page.goto(`${webUrl}/device/approve?user_code=ABCD1234`, {
				waitUntil: "domcontentloaded",
			});
			await page.waitForLoadState("networkidle");
			await page.getByRole("heading", { name: "Authorize Device" }).waitFor();
			await page.getByRole("button", { name: "Approve" }).click();
			await page.waitForURL(`${webUrl}/`);
			assert.equal(deviceCalls[3]?.pathname.endsWith("/approve"), true);
			assert.equal(deviceCalls[3]?.body?.userCode, "ABCD1234");
		}
	);

	flow(
		"sends an AI chat message, records completion, and clears local activity",
		async () => {
			const page = await pageForRole("user");
			await page.goto(`${webUrl}/`, { waitUntil: "domcontentloaded" });
			await page.waitForLoadState("networkidle");
			await page
				.getByRole("navigation", { name: "Catalog" })
				.getByRole("link", { name: "AI chat" })
				.click();
			await page.waitForURL(`${webUrl}/ai`);
			await page.getByRole("heading", { name: "AI chat" }).waitFor();
			const composer = page.getByPlaceholder("Send a message...");
			await composer.fill("Find a tool with vector search");
			await composer.press("Enter");
			await waitForMockState(
				"the AI chat request to reach the server",
				() => state.aiRequests.length === 1
			);
			await page
				.getByText("The Vector Atlas recommendation is available.", {
					exact: true,
				})
				.waitFor();
			const submittedMessages = state.aiRequests[0]?.messages;
			assert.equal(
				submittedMessages?.at(-1)?.parts?.[0]?.text,
				"Find a tool with vector search"
			);

			const activityKey = "updatenight:agent-activity:v1:updatenight-ai";
			const activity = await page.evaluate((key) => {
				const raw = localStorage.getItem(key);
				return raw ? JSON.parse(raw) : [];
			}, activityKey);
			assert.equal(activity[0]?.title, "Find a tool with vector search");
			assert.equal(activity[0]?.outcome.kind, "completed");

			await page.getByRole("tab", { name: "Data" }).click();
			await page.getByRole("button", { name: "Clear agent activity" }).click();
			await page.getByRole("tab", { name: "Activity" }).click();
			await page.getByText("No activity yet", { exact: true }).waitFor();
			assert.equal(
				await page.evaluate((key) => localStorage.getItem(key), activityKey),
				"[]"
			);
		}
	);

	flow(
		"returns event guests after sign-in and persists join and leave actions",
		async () => {
			const page = await pageForRole(undefined);
			const eventUrl = `${webUrl}/events/${seedCommunityEvent.id}`;
			await page.goto(eventUrl, { waitUntil: "domcontentloaded" });
			await page.waitForLoadState("networkidle");
			await page
				.getByRole("heading", { name: seedCommunityEvent.title })
				.waitFor();
			const signInLink = page.getByRole("link", {
				name: "Sign in to join",
			});
			assert.equal(
				await signInLink.getAttribute("href"),
				`/login?redirect=%2Fevents%2F${seedCommunityEvent.id}`
			);
			await signInLink.click();
			await page.getByRole("heading", { name: "Welcome Back" }).waitFor();
			await page.getByPlaceholder("Email").fill("returning@example.test");
			await page.getByPlaceholder("Password").fill("valid-password-123");
			await page
				.getByRole("main")
				.getByRole("button", { name: "Sign In", exact: true })
				.click();
			await page.waitForURL(eventUrl);
			await page.getByRole("button", { name: "Join this event" }).waitFor();

			await page.getByRole("button", { name: "Join this event" }).click();
			await waitForMockState(
				"the event registration to persist",
				() => state.communityEvents[0]?.joined === true
			);
			await page.getByRole("button", { name: "You're going" }).waitFor();
			await page.getByText("5 builders joined", { exact: true }).waitFor();
			assert.equal(
				state.apiCalls.includes(
					`POST /api/community/events/${seedCommunityEvent.id}/join`
				),
				true
			);

			await page.getByRole("button", { name: "You're going" }).click();
			await waitForMockState(
				"the event cancellation to persist",
				() => state.communityEvents[0]?.joined === false
			);
			await page.getByRole("button", { name: "Join this event" }).waitFor();
			await page.getByText("4 builders joined", { exact: true }).waitFor();
			assert.equal(
				state.apiCalls.includes(
					`POST /api/community/events/${seedCommunityEvent.id}/leave`
				),
				true
			);

			await page.goto(`${webUrl}/events`, { waitUntil: "domcontentloaded" });
			await page.waitForLoadState("networkidle");
			await page.getByRole("link", { name: "Hackathons" }).click();
			await page.waitForURL((currentUrl) => {
				const parsedUrl = new URL(currentUrl.href);
				return (
					parsedUrl.pathname === "/events" &&
					parsedUrl.searchParams.get("type") === "hackathon"
				);
			});
			await page
				.getByRole("link", { name: seedCommunityEvent.title })
				.waitFor();
			await page.getByLabel("Search challenges and events").fill("Regression");
			await page
				.locator('form[action="/events"]')
				.getByRole("button", { name: "Search", exact: true })
				.click();
			await page.waitForURL((currentUrl) => {
				const parsedUrl = new URL(currentUrl.href);
				return (
					parsedUrl.pathname === "/events" &&
					parsedUrl.searchParams.get("q") === "Regression" &&
					parsedUrl.searchParams.get("type") === "hackathon"
				);
			});
			await page
				.getByRole("link", { name: seedCommunityEvent.title })
				.waitFor();
			assert.equal(
				state.apiCalls.some(
					(call) =>
						call.includes("/api/community/events?window=upcoming") &&
						call.includes("type=hackathon") &&
						call.includes("q=Regression")
				),
				true
			);
		}
	);

	flow(
		"loads the public news archive and preserves the source referral link",
		async () => {
			const page = await pageForRole(undefined);
			await page.goto(`${webUrl}/news`, { waitUntil: "domcontentloaded" });
			await page.waitForLoadState("networkidle");
			await page.getByRole("heading", { exact: true, name: "News" }).waitFor();
			await page
				.getByText("Public E2E news headline", { exact: true })
				.waitFor();
			await page
				.getByText("A verified public update from the archive fixture.", {
					exact: true,
				})
				.waitFor();
			const sourceLink = page.getByRole("link", {
				name: "Public E2E news headline",
			});
			assert.equal(
				await sourceLink.getAttribute("href"),
				"https://example.test/story?ref=updatenight"
			);
			const sourceRel = await sourceLink.getAttribute("rel");
			assert.equal(sourceRel?.includes("noopener"), true);
			assert.equal(
				state.apiCalls.includes("GET /api/news?limit=200&days=365"),
				true
			);
		}
	);

	flow(
		"opens skill and MCP detail pages and returns to each catalog",
		async () => {
			const page = await pageForRole("user");
			await page.goto(`${webUrl}/`, { waitUntil: "domcontentloaded" });
			await page.waitForLoadState("networkidle");
			await page
				.getByRole("navigation", { name: "Main navigation" })
				.getByRole("link", { name: "Skills", exact: true })
				.click();
			await page.waitForURL(`${webUrl}/skills`);
			await page
				.getByRole("heading", { exact: true, name: "Skills" })
				.waitFor();
			await page.goto(`${webUrl}/skills/example-skill`, {
				waitUntil: "domcontentloaded",
			});
			await page.waitForLoadState("networkidle");
			await page.getByRole("heading", { name: "Example skill" }).waitFor();
			await page.getByRole("heading", { name: "Install" }).waitFor();
			assert.equal(
				await page
					.getByRole("link", { name: "Visit site" })
					.getAttribute("href"),
				"https://example.test/?ref=updatenight"
			);
			await page.getByRole("button", { name: "Back" }).click();
			await page.waitForURL(`${webUrl}/skills`);
			await page
				.getByRole("heading", { exact: true, name: "Skills" })
				.waitFor();

			await page
				.getByRole("navigation", { name: "Main navigation" })
				.getByRole("link", { name: "MCP servers", exact: true })
				.click();
			await page.waitForURL(`${webUrl}/mcp`);
			await page
				.getByRole("heading", { exact: true, name: "MCP servers" })
				.waitFor();
			await page.goto(`${webUrl}/mcp/example-mcp`, {
				waitUntil: "domcontentloaded",
			});
			await page.waitForLoadState("networkidle");
			await page.getByRole("heading", { name: "Example MCP" }).waitFor();
			await page
				.getByText("npx mcp install example-mcp", { exact: true })
				.waitFor();
			await page.getByRole("button", { name: "Back" }).click();
			await page.waitForURL(`${webUrl}/mcp`);
			await page
				.getByRole("heading", { exact: true, name: "MCP servers" })
				.waitFor();
		}
	);

	flow(
		"subscribes to the directory digest and shows a retryable server error",
		async () => {
			const page = await pageForRole(undefined);
			await page.goto(`${webUrl}/`, { waitUntil: "domcontentloaded" });
			await page.waitForLoadState("networkidle");
			await page
				.getByRole("banner")
				.getByRole("link", { name: "Update Night home" })
				.click();
			await page.waitForURL(`${webUrl}/directory`);
			await page
				.getByRole("heading", {
					name: "Tools, skills, MCP servers and components",
				})
				.waitFor();
			const email = page.getByPlaceholder("your@email.com");
			await email.fill("subscriber@example.test");
			await page.getByRole("button", { name: "Subscribe" }).click();
			await waitForMockState(
				"the newsletter address to persist",
				() => state.waitlistSignups.length === 1
			);
			await page
				.getByRole("status")
				.getByText("You're on the list. We'll send the weekly digest.")
				.waitFor();
			assert.deepEqual(state.waitlistSignups[0], {
				email: "subscriber@example.test",
				source: "directory",
			});

			state.waitlistFailure = true;
			await email.fill("retry@example.test");
			await page.getByRole("button", { name: "Subscribe" }).click();
			await page
				.getByRole("alert")
				.getByText("Could not subscribe right now. Please try again.")
				.waitFor();
			assert.equal(state.waitlistSignups.length, 1);
		}
	);

	flow(
		"searches results, builds a cart prompt, and persists cart changes",
		async () => {
			const page = await pageForRole("user");
			await page
				.context()
				.grantPermissions(["clipboard-read", "clipboard-write"], {
					origin: webUrl,
				});
			await page.goto(`${webUrl}/search?q=First%20query`, {
				waitUntil: "domcontentloaded",
			});
			await page.waitForLoadState("networkidle");
			await page
				.getByRole("link", { name: "Regression Search Tool" })
				.first()
				.waitFor();
			assert.equal(state.searchRequests[0], "First query");

			const search = page.getByPlaceholder(
				"Search tools, skills, MCP servers, components..."
			);
			await search.fill("Second query");
			await search
				.locator("xpath=..")
				.getByRole("button", { name: "Search", exact: true })
				.click();
			await page.waitForURL(
				(url) =>
					url.pathname === "/search" &&
					url.searchParams.get("q") === "Second query"
			);
			await page
				.getByRole("link", { name: "Second Search Result" })
				.first()
				.waitFor();
			assert.equal(state.searchRequests[1], "Second query");

			await page.getByRole("button", { name: "Add to cart" }).click();
			await page.getByRole("link", { name: "Stack, 1 item" }).click();
			await page.getByRole("heading", { exact: true, name: "Stack" }).waitFor();
			await page
				.getByRole("link", { name: "Second Search Result" })
				.first()
				.waitFor();

			await page.getByRole("button", { name: "Add instructions" }).click();
			await page
				.getByLabel("Instructions for Second Search Result")
				.fill("Keep the integration small.");
			await page.getByLabel("Add instructions for the whole cart").check();
			await page
				.getByRole("textbox", { name: "Instructions for the whole cart" })
				.fill("Use the existing design system.");
			await page.getByRole("button", { name: "Deselect all" }).click();
			assert.equal(
				await page.getByRole("button", { name: "Copy prompt" }).isDisabled(),
				true
			);
			await page.getByRole("button", { name: "Select all" }).click();

			await page.getByRole("button", { name: "Copy prompt" }).click();
			await page.getByRole("button", { name: "Copied" }).waitFor();
			const copiedPrompt = await page.evaluate(() =>
				navigator.clipboard.readText()
			);
			assert.equal(copiedPrompt.includes("Second Search Result"), true);
			assert.equal(copiedPrompt.includes("Keep the integration small"), true);
			assert.equal(
				copiedPrompt.includes("Use the existing design system"),
				true
			);

			const savedCart = await page.evaluate(() =>
				JSON.parse(
					localStorage.getItem("updatenight:catalog-cart:v1") ?? "null"
				)
			);
			assert.equal(savedCart.items[0]?.selected, true);
			assert.equal(
				savedCart.items[0]?.instructions,
				"Keep the integration small."
			);
			assert.equal(savedCart.projectInstructionsEnabled, true);
			assert.equal(
				savedCart.projectInstructions,
				"Use the existing design system."
			);

			await page.getByRole("button", { name: "Remove from stack" }).click();
			await page.getByText("Your stack is empty").waitFor();
			await page.reload({ waitUntil: "domcontentloaded" });
			await page.getByText("Your stack is empty").waitFor();
		}
	);
}
