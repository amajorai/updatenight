// Billing, sponsorship checkout, account menu, navigation and sign-up flows.

import assert from "node:assert/strict";
import { resolve } from "node:path";
import {
	BROWSE_PUBLISHERS_LINK,
	BROWSE_TOOLS_LINK,
	repositoryRoot,
} from "./admin-workflows.constants.mjs";
import { flow, pageForRole, webUrl } from "./admin-workflows.fixture.mjs";
import {
	waitForMockState,
	waitForText,
} from "./admin-workflows.page-helpers.mjs";
import { state } from "./admin-workflows.state.mjs";

export function registerCheckoutFlows() {
	flow(
		"switches billing periods and starts the selected checkout",
		async () => {
			const page = await pageForRole("user");
			await page.route("https://checkout.example.test/**", (route) =>
				route.fulfill({
					body: "<title>Checkout fixture</title>",
					contentType: "text/html",
					status: 200,
				})
			);
			await page.goto(`${webUrl}/pricing`, { waitUntil: "domcontentloaded" });
			await page.waitForLoadState("networkidle");
			await page
				.getByRole("heading", { name: "Start free. Upgrade when it clicks." })
				.waitFor();
			const proCard = page
				.getByText("Pro", { exact: true })
				.locator("xpath=../..");

			await page.getByRole("button", { name: "Monthly" }).click();
			await page
				.getByRole("button", { name: "Monthly", pressed: true })
				.waitFor();
			await proCard.getByText("/mo", { exact: true }).waitFor();

			await page.getByRole("button", { name: "Yearly" }).click();
			await page
				.getByRole("button", { name: "Yearly", pressed: true })
				.waitFor();
			await proCard.getByText("/yr", { exact: true }).waitFor();

			await page.getByRole("button", { name: "Monthly" }).click();
			await proCard.getByRole("button", { name: "Upgrade" }).click();
			await page.waitForURL("https://checkout.example.test/session-1");
			assert.deepEqual(state.billingCheckouts, [
				{ period: "monthly", tier: "pro" },
			]);
		}
	);

	flow(
		"submits sponsorship onboarding and enforces the ad-copy limit",
		async () => {
			const page = await pageForRole(undefined);
			await page.goto(`${webUrl}/sponsorships/onboard`, {
				waitUntil: "domcontentloaded",
			});
			await page.getByText("Invalid link").waitFor();

			await page.goto(`${webUrl}/sponsorships/onboard?token=invalid-token`, {
				waitUntil: "domcontentloaded",
			});
			await page.waitForLoadState("networkidle");
			await page.getByRole("heading", { name: "Sponsorship setup" }).waitFor();
			await page.getByPlaceholder("Acme Inc.").fill("E2E Sponsor");
			await page
				.getByRole("textbox", { name: "Website URL *", exact: true })
				.fill("https://sponsor.example.test");
			await page.getByRole("button", { name: "Submit" }).click();
			await waitForMockState("the invalid onboarding token request", () =>
				state.apiCalls.includes("POST /api/sponsorships/onboard")
			);
			await page
				.getByRole("alert")
				.getByText("Onboarding token is invalid.", { exact: true })
				.waitFor();
			assert.equal(state.sponsorshipOnboardings.length, 0);

			await page.goto(
				`${webUrl}/sponsorships/onboard?token=valid-onboarding-token`,
				{ waitUntil: "domcontentloaded" }
			);
			await page.waitForLoadState("networkidle");
			await page.getByPlaceholder("Acme Inc.").fill("E2E Sponsor");
			await page
				.getByRole("textbox", { name: "Website URL *", exact: true })
				.fill("https://sponsor.example.test");
			await page
				.getByPlaceholder("https://acme.com/logo.png")
				.fill("https://sponsor.example.test/logo.png");
			await page.getByPlaceholder("Try Free").fill("Try the demo");
			await page
				.getByPlaceholder("https://acme.com/try")
				.fill("https://sponsor.example.test/demo");
			const adCopy = page.getByPlaceholder("A line or two about your product");
			await adCopy.fill("S".repeat(160));
			assert.equal((await adCopy.inputValue()).length, 150);
			await page.getByText("150/150 characters", { exact: true }).waitFor();
			await page.getByRole("button", { name: "Submit" }).click();
			await waitForMockState(
				"the sponsorship onboarding data to persist",
				() => state.sponsorshipOnboardings.length === 1
			);
			await waitForText(page, "Thanks, we have your details");
			assert.deepEqual(state.sponsorshipOnboardings[0], {
				adCopy: "S".repeat(150),
				companyName: "E2E Sponsor",
				ctaText: "Try the demo",
				ctaUrl: "https://sponsor.example.test/demo",
				logoUrl: "https://sponsor.example.test/logo.png",
				token: "valid-onboarding-token",
				websiteUrl: "https://sponsor.example.test",
			});
			assert.equal(
				state.apiCalls.includes("POST /api/sponsorships/onboard"),
				true
			);
		}
	);

	flow("redirects legacy brand URLs to the publisher pages", async () => {
		const page = await pageForRole(undefined);
		await page.goto(`${webUrl}/brands`, { waitUntil: "domcontentloaded" });
		await page.waitForURL(`${webUrl}/publishers`);
		await page.getByRole("heading", { name: "Publishers" }).waitFor();

		await page.goto(`${webUrl}/brands/example-publisher`, {
			waitUntil: "domcontentloaded",
		});
		await page.waitForURL(`${webUrl}/publishers/example-publisher`);
		await page.getByRole("heading", { name: "Example Publisher" }).waitFor();
	});

	flow("loads the profile page and opens account editing", async () => {
		const page = await pageForRole("user");
		await page.goto(`${webUrl}/profile`, { waitUntil: "domcontentloaded" });
		await page.waitForLoadState("networkidle");
		await page.getByRole("heading", { name: "E2E User" }).waitFor();
		await page
			.getByRole("link", { exact: true, name: "Example tool" })
			.waitFor();
		await page.getByRole("link", { name: "Edit profile" }).click();
		await page.waitForURL(`${webUrl}/account`);
		await page.getByRole("heading", { name: "Account", exact: true }).waitFor();
	});

	flow("signs out from the account menu and clears the session", async () => {
		const page = await pageForRole("user");
		await page.goto(`${webUrl}/tools`, { waitUntil: "domcontentloaded" });
		await page.getByRole("heading", { name: "Tools" }).waitFor();
		await page
			.getByRole("button", { exact: true, name: "Account menu" })
			.click();
		await page.getByRole("menuitem", { name: "Sign out" }).click();
		await page.waitForURL(`${webUrl}/`);
		await page.getByRole("link", { name: "Sign in", exact: true }).waitFor();
		assert.deepEqual(state.authCalls, [{ path: "/api/auth/sign-out" }]);
		const cookies = await page.context().cookies(webUrl);
		assert.equal(
			cookies.some((cookie) => cookie.name === "e2e-role"),
			false
		);
		await page.goto(`${webUrl}/account`, { waitUntil: "domcontentloaded" });
		await page.waitForURL(`${webUrl}/login`);
		await page.getByRole("heading", { name: "Welcome Back" }).waitFor();
	});

	flow(
		"opens the MCP server and skill resources from the account menu",
		async () => {
			const page = await pageForRole("user");
			await page.context().route("https://github.com/**", (route) =>
				route.fulfill({
					body: "<title>GitHub resource fixture</title>",
					contentType: "text/html",
					status: 200,
				})
			);
			await page.goto(`${webUrl}/tools`, { waitUntil: "domcontentloaded" });
			const accountMenu = page.getByRole("button", {
				exact: true,
				name: "Account menu",
			});

			await accountMenu.click();
			const mcpPagePromise = page.waitForEvent("popup");
			await page.getByRole("menuitem", { name: "MCP Server" }).click();
			const mcpPage = await mcpPagePromise;
			await mcpPage.waitForURL("https://github.com/amajorai/updatenight-mcp");
			assert.equal(
				mcpPage.url(),
				"https://github.com/amajorai/updatenight-mcp"
			);
			await mcpPage.close();

			await accountMenu.click();
			const skillPagePromise = page.waitForEvent("popup");
			await page
				.getByRole("menuitem", { name: "Agent skill", exact: true })
				.click();
			const skillPage = await skillPagePromise;
			await skillPage.waitForURL(
				"https://github.com/amajorai/updatenight-skill"
			);
			assert.equal(
				skillPage.url(),
				"https://github.com/amajorai/updatenight-skill"
			);
			await skillPage.close();
		}
	);

	flow("mobile navigation opens every primary route", async () => {
		const page = await pageForRole(undefined);
		await page.setViewportSize({ height: 844, width: 390 });
		await page.goto(`${webUrl}/`, { waitUntil: "domcontentloaded" });
		await page.waitForLoadState("networkidle");
		await page.addStyleTag({
			content: "nextjs-portal { display: none !important; }",
		});
		const navigation = page.getByRole("navigation", {
			name: "Mobile navigation",
		});
		await navigation.getByRole("link", { name: "Home" }).waitFor();
		await navigation.getByRole("link", { name: "Sign in" }).waitFor();

		await navigation.getByRole("button", { name: "Browse" }).click();
		const browse = page.getByRole("dialog", { name: "Browse" });
		await browse.getByRole("link", { name: BROWSE_TOOLS_LINK }).click();
		await page.waitForURL(`${webUrl}/tools`);
		await page.getByRole("heading", { name: "Tools" }).waitFor();
		await page.screenshot({
			fullPage: true,
			path: resolve(repositoryRoot, "verification/mobile-bottom-nav-proof.png"),
		});

		await navigation.getByRole("button", { name: "Browse" }).click();
		await page
			.getByRole("dialog", { name: "Browse" })
			.getByRole("link", { name: BROWSE_PUBLISHERS_LINK })
			.click();
		await page.waitForURL(`${webUrl}/publishers`);

		await navigation.getByRole("link", { name: "News" }).click();
		await page.waitForURL(`${webUrl}/news`);

		await navigation.getByRole("button", { name: "Search" }).click();
		await page
			.getByPlaceholder("Search tools, skills, MCP servers, components...")
			.waitFor();
		await page.keyboard.press("Escape");

		await navigation.getByRole("link", { name: "Home" }).click();
		await page.waitForURL(`${webUrl}/directory`);
		await navigation.getByRole("link", { name: "Sign in" }).click();
		await page.waitForURL(`${webUrl}/login`);
		await page.getByRole("heading", { name: "Welcome Back" }).waitFor();
	});

	flow("loads the personalized dashboard and its catalog action", async () => {
		const page = await pageForRole("user");
		await page.goto(`${webUrl}/dashboard`, { waitUntil: "domcontentloaded" });
		await page.waitForLoadState("networkidle");
		await page.locator("main").getByText("E2E User", { exact: true }).waitFor();
		await page.getByText("Free plan", { exact: true }).waitFor();
		await page
			.getByText("Your feed will personalize as you explore", { exact: true })
			.waitFor();
		const catalogLink = page.getByRole("link", {
			name: "Browse the catalog",
		});
		assert.equal(await catalogLink.getAttribute("href"), "/tools");
		await catalogLink.click();
		await page.waitForURL(`${webUrl}/tools`);
		await page.getByRole("heading", { name: "Tools", exact: true }).waitFor();
	});

	flow("shows pending and active purchase confirmation states", async () => {
		const guestPage = await pageForRole(undefined);
		await guestPage.goto(`${webUrl}/success`, {
			waitUntil: "domcontentloaded",
		});
		await guestPage
			.getByRole("heading", { name: "Payment received." })
			.waitFor();
		await guestPage.getByText("Pending activation", { exact: true }).waitFor();
		await guestPage.getByRole("link", { name: "Go" }).first().waitFor();

		state.subscriptionTier = "lifetime";
		const memberPage = await pageForRole("user");
		await memberPage.goto(`${webUrl}/success`, {
			waitUntil: "domcontentloaded",
		});
		await memberPage.getByRole("heading", { name: "You're in." }).waitFor();
		await memberPage.getByText("Lifetime", { exact: true }).waitFor();
		await memberPage
			.getByText("Founding Member", { exact: true })
			.first()
			.waitFor();
		await memberPage
			.getByText(
				"Your lifetime access is active. Welcome to the founding cohort.",
				{
					exact: true,
				}
			)
			.waitFor();
	});

	flow(
		"checks sponsor slot availability and starts the selected checkout",
		async () => {
			const page = await pageForRole("user");
			await page.route("https://checkout.example.test/**", (route) =>
				route.fulfill({
					body: "<title>Sponsorship checkout fixture</title>",
					contentType: "text/html",
					status: 200,
				})
			);
			await page.goto(`${webUrl}/advertise`, { waitUntil: "domcontentloaded" });
			await page.waitForLoadState("networkidle");
			await page
				.getByRole("heading", { name: "Advertise on Update Night" })
				.waitFor();
			for (const price of ["$99", "$199", "$499"]) {
				await page.getByText(price, { exact: true }).waitFor();
			}
			assert.equal(await page.getByText("Newsletter sponsor").count(), 0);
			// Tools are full, so the kind picker opens on the first open kind.
			const kind = page.getByLabel("Kind of entry");
			assert.equal(await kind.inputValue(), "skill");
			await page.getByText("1 place left", { exact: true }).waitFor();
			await page.getByRole("button", { name: "Sold out" }).waitFor();
			assert.equal(
				await page.getByRole("button", { name: "Sold out" }).isDisabled(),
				true
			);
			await kind.selectOption("mcp");
			await page.getByText("5 places left", { exact: true }).waitFor();
			await page.getByRole("button", { name: "Get started" }).nth(1).click();
			await page.waitForURL(
				"https://checkout.example.test/sponsorship-starter"
			);
			assert.deepEqual(state.sponsorshipCheckouts, [
				{ slot: "starter", kind: "mcp" },
			]);
		}
	);

	flow("shows a retryable error when an ad tier sells out", async () => {
		const page = await pageForRole("user");
		state.sponsorshipCheckoutFailure = true;
		await page.goto(`${webUrl}/advertise`, { waitUntil: "domcontentloaded" });
		await page.waitForLoadState("networkidle");
		const checkoutButton = page
			.getByRole("button", { name: "Get started" })
			.first();
		await checkoutButton.click();
		await waitForMockState(
			"the ad-tier checkout request to reach the API fixture",
			() => state.sponsorshipCheckouts.length === 1
		);
		await waitForText(page, "No slots available for this tier");
		await page.getByRole("button", { name: "Get started" }).first().waitFor();
		assert.deepEqual(state.sponsorshipCheckouts, [{ slot: "spotlight" }]);
	});

	flow(
		"validates sign-up input and shows duplicate account errors",
		async () => {
			const page = await pageForRole(undefined);
			await page.goto(`${webUrl}/signup`, { waitUntil: "domcontentloaded" });
			await page.waitForLoadState("networkidle");
			await page.getByRole("heading", { name: "Create Account" }).waitFor();
			await page.getByPlaceholder("Full name").fill("A");
			await page.getByPlaceholder("yourhandle").fill("bad-handle");
			await page.getByPlaceholder("Email").fill("valid@example.test");
			await page.getByPlaceholder("Password").fill("short");
			const submitButton = page.getByRole("button", { name: "Create Account" });
			assert.equal(await submitButton.isDisabled(), false);
			await submitButton.click();
			await waitForText(page, "Name must be at least 2 characters");
			await page
				.getByText("Only lowercase letters, numbers, and underscores")
				.waitFor();
			await page.getByText("Password must be at least 8 characters").waitFor();
			assert.equal(state.authCalls.length, 0);

			const emailField = page.getByPlaceholder("Email");
			await emailField.fill("not-an-email");
			assert.equal(
				await emailField.evaluate((input) => input.validity.typeMismatch),
				true
			);
			await submitButton.click();
			assert.equal(state.authCalls.length, 0);

			await page.getByPlaceholder("Full name").fill("Taken Account");
			await page.getByPlaceholder("yourhandle").fill("taken_account");
			await emailField.fill("taken@example.test");
			await page.getByPlaceholder("Password").fill("valid-password-123");
			await page.getByRole("button", { name: "Create Account" }).click();
			const duplicateAccountNotice = page
				.locator("[data-sonner-toast]")
				.filter({ hasText: "Email is already registered" });
			await duplicateAccountNotice.waitFor();
			assert.equal(await duplicateAccountNotice.count(), 1);
			assert.deepEqual(state.authCalls, [
				{ email: "taken@example.test", path: "/api/auth/sign-up/email" },
			]);
		}
	);
}
