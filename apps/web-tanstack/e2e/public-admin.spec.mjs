import { expect, test } from "playwright/test";
import { mkdir } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
	APP_ORIGIN,
	addSessionCookie,
	closeE2EApp,
	e2eState,
	fixtureAvatarSvg,
	loadE2EApp,
	resetE2EState,
	waitForReactHandler,
	waitForReactHydration,
} from "./public-admin.fixture.mjs";
import { registerAdminTests } from "./public-admin.admin-tests.mjs";

test.beforeAll(loadE2EApp, 90_000);

test.beforeEach(async ({ page }) => {
	resetE2EState();
	await page.route("**://api.dicebear.com/**", (route) =>
		route.fulfill({ body: fixtureAvatarSvg, contentType: "image/svg+xml" }),
	);
	await page.route("**://example.test/avatars/**", (route) =>
		route.fulfill({ body: fixtureAvatarSvg, contentType: "image/svg+xml" }),
	);
});

test.afterAll(async () => {
	await closeE2EApp?.();
});

test("public search opens the matching published skill detail", async ({ page }) => {
	await page.goto("/search?q=Regression%20Skill");

	await expect(page.getByText('1 result for "Regression Skill"')).toBeVisible();
	await expect(
		page.getByRole("link", { name: /Regression Fixture Skill/ }).first(),
	).toBeVisible();
	await page.getByRole("link", { name: /Regression Fixture Skill/ }).first().click();

	await expect(page).toHaveURL(/\/skills\/regression-skill$/);
	await expect(
		page.getByRole("heading", { name: "Regression Fixture Skill" }),
	).toBeVisible();
	await expect(page.getByRole("heading", { name: "About" })).toBeVisible();
	await expect(
		page.getByText("This detail page was loaded through the public search flow."),
	).toBeVisible();
	await expect(page.getByRole("link", { name: "Visit site" })).toHaveAttribute(
		"href",
		"https://example.test/skill?ref=updatenight",
	);
});

// Opens /admin/news and waits for its three fixture rows.
async function openNewsGrid(page) {
	await page.goto("/admin/news");
	await expect(page.getByRole("heading", { name: "News" })).toBeVisible();
	const grid = page.getByRole("grid", { name: "Data grid" });
	const bodyRows = grid.locator('[data-slot="grid-body"] [role="row"]');
	await expect(bodyRows).toHaveCount(3, { timeout: 30_000 });
	return { grid, bodyRows };
}

test("admin news grid filtering changes rendered rows and reset restores them", async ({
	page,
}) => {
	const { bodyRows } = await openNewsGrid(page);

	await page.getByRole("button", { name: /^Filter/ }).click();
	await page.getByRole("button", { name: "Add filter" }).click();
	await page.getByPlaceholder("Value").fill("Zeta");
	await expect(bodyRows).toHaveCount(1);
	await expect(bodyRows.first()).toContainText("Zeta launch report");
	await expect(bodyRows.first()).not.toContainText("Alpha release notes");
	await page.getByRole("button", { name: "Reset filters" }).click();
	await expect(bodyRows).toHaveCount(3);
});

test("admin news grid sorting changes row order and column visibility", async ({
	page,
}) => {
	const { grid, bodyRows } = await openNewsGrid(page);

	await page.getByRole("button", { name: /^Sort/ }).click();
	await page.getByRole("button", { name: "Add sort" }).click();
	await page.getByRole("dialog", { name: "Sort by" })
		.getByRole("combobox")
		.click();
	await page.getByRole("option", { name: "Desc" }).click();
	await expect(
		grid.getByRole("columnheader", { name: /Title/ }),
	).toHaveAttribute("aria-sort", "descending");
	await expect(bodyRows.nth(0).getByRole("gridcell").nth(1)).toContainText(
		"Zeta launch report",
	);
	await expect(bodyRows.nth(2).getByRole("gridcell").nth(1)).toContainText(
		"Alpha release notes",
	);

	await page.getByRole("combobox", { name: "Toggle columns" }).click();
	const columnSearch = page.getByPlaceholder("Search columns...");
	await columnSearch.fill("sourceName");
	await columnSearch.press("Enter");
	await expect(grid.getByRole("columnheader", { name: "Source" })).toHaveCount(0);
	await page.getByRole("combobox", { name: "Toggle columns" }).click();
	await page.getByPlaceholder("Search columns...").fill("sourceName");
	await page.getByPlaceholder("Search columns...").press("Enter");
	await expect(grid.getByRole("columnheader", { name: "Source" })).toBeVisible();
	await page.keyboard.press("Escape");
	await expect(page.getByPlaceholder("Search columns...")).toBeHidden();

	const screenshotPath = path.join(
		path.dirname(fileURLToPath(import.meta.url)),
		"artifacts",
		"tanstack-admin-news-grid.png",
	);
	await mkdir(path.dirname(screenshotPath), { recursive: true });
	await page.screenshot({
		path: screenshotPath,
		fullPage: true,
	});
});

test("login failure stays on the form and valid credentials reach the requested profile", async ({ page }) => {
	await page.goto("/login?redirect=%2Fprofile");
	await page.getByPlaceholder("Email").fill("member@example.test");
	await page.getByPlaceholder("Password").fill("wrong-password");
	await page.getByRole("main").getByRole("button", { name: "Sign in" }).click();
	await expect(page.getByText("Invalid email or password")).toBeVisible();
	await expect(page).toHaveURL(/\/login\?/);

	await page.getByPlaceholder("Password").fill("correct-password");
	await page.getByRole("main").getByRole("button", { name: "Sign in" }).click();
	await expect(page).toHaveURL(/\/profile$/);
	await expect(page.getByRole("heading", { name: "E2E Member" })).toBeVisible();
	await expect(page.getByText("@e2e_member", { exact: true })).toBeVisible();
});

test("signup validation blocks invalid details and a valid signup creates the profile", async ({ page }) => {
	await page.goto("/signup?redirect=%2Fprofile");
	const submit = page.getByRole("button", { name: "Create account" });
	await page.getByPlaceholder("Full name").fill("A");
	await page.getByPlaceholder("yourhandle").fill("bad.handle");
	await page.getByPlaceholder("Email").fill("not-an-email");
	await page.getByPlaceholder("Password").fill("short");
	await expect(page.getByText("Name must be at least 2 characters")).toBeVisible();
	await expect(page.getByText("Only lowercase letters, numbers, and underscores")).toBeVisible();
	await expect(page.getByText("Invalid email address")).toBeVisible();
	await expect(page.getByText("Password must be at least 8 characters")).toBeVisible();
	await expect(submit).toBeDisabled();

	await page.getByPlaceholder("Full name").fill("E2E New User");
	await page.getByPlaceholder("yourhandle").fill("new_member");
	await page.getByPlaceholder("Email").fill("new.member@example.test");
	await page.getByPlaceholder("Password").fill("correct-password");
	await expect(submit).toBeEnabled();
	await submit.click();
	await expect(page).toHaveURL(/\/profile$/);
	await expect(page.getByRole("heading", { name: "E2E New User" })).toBeVisible();
	await expect(page.getByText("@new_member", { exact: true })).toBeVisible();
});

test("device codes reject invalid input and both approval decisions are recorded", async ({ page }) => {
	const failedServerCalls = [];
	page.on("requestfailed", (request) => {
		if (request.url().startsWith(APP_ORIGIN) && request.url().includes("_serverFn")) {
			failedServerCalls.push({ url: request.url(), error: request.failure()?.errorText });
		}
	});
	await addSessionCookie(page, "member");
	await page.goto("/device");
	await expect(page.getByRole("button", { name: /E2E Member/ }).first()).toBeVisible();
	const codeInput = page.getByPlaceholder("ABCD-1234");
	await codeInput.fill("BAD-0000");
	await expect(codeInput).toHaveValue("BAD-0000");
	await expect(page.getByRole("button", { name: "Continue" })).toBeEnabled();
	await page.getByRole("button", { name: "Continue" }).click();
	await expect(page.getByText("Invalid or expired code")).toBeVisible();

	await page.getByPlaceholder("ABCD-1234").fill("abcd-1234");
	await page.getByRole("button", { name: "Continue" }).click();
	await expect(page).toHaveURL(/\/device\/approve\?user_code=ABCD1234$/);
	await expect(page.getByRole("heading", { name: "Authorize Device" })).toBeVisible();
	await page.getByRole("button", { name: "Approve" }).click();
	await expect(page).toHaveURL(`${APP_ORIGIN}/`);
	await expect(page.getByRole("heading", { name: "The missing directory for builders." })).toBeVisible();
	await expect(failedServerCalls).toEqual([]);

	await page.goto("/device");
	await expect(page.getByRole("button", { name: /E2E Member/ }).first()).toBeVisible();
	await page.getByPlaceholder("ABCD-1234").fill("abcd-1234");
	await page.getByRole("button", { name: "Continue" }).click();
	await expect(page).toHaveURL(/\/device\/approve\?user_code=ABCD1234$/);
	await page.getByRole("button", { name: "Deny" }).click();
	await expect(page).toHaveURL(`${APP_ORIGIN}/`);
	await expect(page.getByRole("heading", { name: "The missing directory for builders." })).toBeVisible();
	await expect(failedServerCalls).toEqual([]);

	const events = await page.evaluate(() => JSON.parse(localStorage.getItem("un_e2e_events") ?? "[]"));
	expect(events).toEqual([
		{ type: "device-approved", userCode: "ABCD1234" },
		{ type: "device-denied", userCode: "ABCD1234" },
	]);
});

test("device authorization links prefill and preserve the supplied user code", async ({ page }) => {
	await addSessionCookie(page, "member");
	await page.goto("/device?user_code=ABCD1234");
	await expect(page.getByRole("button", { name: /E2E Member/ }).first()).toBeVisible();
	await expect(page.getByPlaceholder("ABCD-1234")).toHaveValue("ABCD1234");
	await expect(page.getByRole("button", { name: "Continue" })).toBeEnabled();
});

test("profile shows saved work and account changes persist through profile and avatar controls", async ({ page }) => {
	await addSessionCookie(page, "member");
	await page.goto("/profile");
	await expect(page.getByRole("heading", { name: "E2E Member" })).toBeVisible();
	const profileAvatar = page.locator('img[alt="E2E Member"]').first();
	await expect.poll(() =>
		profileAvatar.evaluate((image) => image.complete && image.naturalWidth > 0),
	).toBe(true);
	await expect(page.getByText("@e2e_member", { exact: true })).toBeVisible();
	await expect(page.getByText("1", { exact: true })).toBeVisible();
	await expect(page.getByRole("link", { name: /Regression Fixture Skill/ })).toBeVisible();

	await page.goto("/account");
	await waitForReactHydration(page);
	await expect(page.getByRole("heading", { name: "Account" })).toBeVisible();
	await page.getByRole("button", { name: "Edit", exact: true }).click();
	await expect(page.locator("#account-name")).toBeVisible();
	await page.locator("#account-name").fill("Updated E2E Member");
	await page.locator("#account-username").fill("updated_member");
	await page.getByRole("button", { name: "Save", exact: true }).click();
	await expect.poll(() => e2eState.users.find((user) => user.id === "e2e-user")?.name).toBe("Updated E2E Member");
	await page.goto("/profile");
	await expect(page.getByRole("heading", { name: "Updated E2E Member" })).toBeVisible();
	await expect(page.getByText("@updated_member", { exact: true })).toBeVisible();

	await page.goto("/account");
	await waitForReactHydration(page);
	const avatarTrigger = page.locator("button").filter({ has: page.locator('img[alt="Updated E2E Member"]') }).first();
	await avatarTrigger.click();
	const chooserPromise = page.waitForEvent("filechooser");
	await page.getByRole("menuitem", { name: "Change avatar" }).click();
	const chooser = await chooserPromise;
	await chooser.setFiles({ name: "avatar.png", mimeType: "image/png", buffer: Buffer.from("e2e avatar") });
	await expect.poll(() => e2eState.users.find((user) => user.id === "e2e-user")?.image).toBe("https://example.test/avatars/e2e-user-1.png");
	await expect.poll(() => e2eState.avatarRequests).toEqual([
		{ userId: "e2e-user", action: "upload", image: "https://example.test/avatars/e2e-user-1.png" },
	]);

	await avatarTrigger.click();
	await page.getByRole("menuitem", { name: "Remove avatar" }).click();
	await expect.poll(() => e2eState.users.find((user) => user.id === "e2e-user")?.image).toBeNull();
	await expect(e2eState.avatarRequests).toHaveLength(2);
});

test("library folders, filters, view modes, and centered layout update and persist", async ({ page }) => {
	const hydrationErrors = [];
	page.on("console", (message) => {
		if (message.type() === "error" && /hydration failed/i.test(message.text())) {
			hydrationErrors.push(message.text());
		}
	});
	await addSessionCookie(page, "member");
	await page.goto("/library");
	await waitForReactHydration(page);
	await expect(page.getByRole("heading", { name: "Library" })).toBeVisible();
	await expect(page.getByRole("link", { name: /Regression Fixture Skill/ }).first()).toBeVisible();

	await page.getByRole("button", { name: "New folder" }).click();
	const folderInput = page.getByPlaceholder("Folder name");
	await folderInput.fill("E2E Research");
	await folderInput.press("Enter");
	await expect(page.getByRole("button", { name: "E2E Research 0", exact: true })).toBeVisible();
	await expect.poll(() => e2eState.collections.map((collection) => collection.name)).toEqual(["E2E Research"]);

	const savedSection = page.locator("section").filter({ has: page.getByRole("heading", { name: "Saved", exact: true }) });
	await page.getByRole("button", { name: "List" }).click();
	await expect(savedSection.locator("div.divide-y")).toBeVisible();
	await expect(page.getByRole("button", { name: "List" })).toHaveClass(/bg-foreground/);
	await page.getByRole("button", { name: "Toggle centered layout" }).click();
	await expect.poll(() => page.evaluate(() => localStorage.getItem("libraryViewMode"))).toBe("list");
	await expect.poll(() => page.evaluate(() => localStorage.getItem("libraryCentered"))).toBe("false");
	await page.reload();
	await expect(page.getByRole("button", { name: "List" })).toHaveClass(/bg-foreground/);
	await expect(savedSection.locator("div.divide-y")).toBeVisible();
	const screenshotPath = path.join(
		path.dirname(fileURLToPath(import.meta.url)),
		"artifacts",
		"tanstack-library-preferences.png",
	);
	await mkdir(path.dirname(screenshotPath), { recursive: true });
	await page.screenshot({ path: screenshotPath, fullPage: true });
	expect(hydrationErrors).toEqual([]);

	await page.getByRole("button", { name: "E2E Research 0", exact: true }).click();
	await expect(page.getByText("No saves in this folder.")).toBeVisible();
	const deleteFolder = page.getByRole("button", { name: "Delete E2E Research" });
	await deleteFolder.hover();
	await expect(deleteFolder).toHaveCSS("opacity", "1");
	const deleteScreenshotPath = path.join(
		path.dirname(fileURLToPath(import.meta.url)),
		"artifacts",
		"tanstack-library-folder-delete.png",
	);
	await page.screenshot({ path: deleteScreenshotPath, fullPage: true });
	await deleteFolder.click();
	await expect(page.getByRole("button", { name: "E2E Research 0", exact: true })).toHaveCount(0);
	await expect(e2eState.collections).toHaveLength(0);
});

test("organization creation, activation, and settings rename persist", async ({ page }) => {
	await addSessionCookie(page, "member");
	await page.goto("/profile");
	const orgButton = page.getByRole("button", { name: /E2E Member/ }).first();
	await expect(orgButton).toBeVisible();
	await orgButton.click();
	await page.getByRole("menuitem", { name: "Create publisher" }).click();
	await page.getByRole("dialog", { name: "Create publisher" }).getByLabel("Name").fill("E2E Research Group");
	await page.getByRole("dialog", { name: "Create publisher" }).getByRole("button", { name: "Create" }).click();
	await expect(page.getByRole("button", { name: /E2E Research Group/ }).first()).toBeVisible();
	await page.getByRole("button", { name: /E2E Research Group/ }).first().click();
	await page.getByRole("menuitem", { name: "Organization Settings" }).click();
	await expect(page).toHaveURL(/\/org\/e2e-research-group$/);
	await expect(page.getByText("Organization Name", { exact: true })).toBeVisible();
	await page.getByPlaceholder("Organization name").fill("Updated E2E Group");
	await page.getByRole("button", { name: "Save", exact: true }).click();
	await expect(page.getByRole("heading", { name: "Updated E2E Group", exact: true })).toBeVisible();
	await expect.poll(() => page.evaluate(() => JSON.parse(localStorage.getItem("un_e2e_organizations") ?? "[]").map((organization) => organization.name))).toEqual(["Updated E2E Group"]);
});

test("AI chat sends the user prompt and renders the fixture response", async ({ page }) => {
	const runtimeErrors = [];
	page.on("console", (message) => {
		if (message.type() === "error" && !message.text().includes("net::ERR_NETWORK_ACCESS_DENIED")) {
			runtimeErrors.push(message.text());
		}
	});
	page.on("pageerror", (error) => runtimeErrors.push(error.message));
	await page.goto("/ai");
	await waitForReactHydration(page);
	const input = page.getByPlaceholder("Send a message...");
	await page.waitForFunction(() => {
		const element = document.querySelector('textarea[placeholder="Send a message..."]');
		return element && Object.keys(element).some((key) => key.startsWith("__reactProps$"));
	}, null, { timeout: 15_000 });
	await input.fill("Summarize this test fixture");
	await input.press("Enter");
	await expect(input).toHaveValue("");
	await expect.poll(() => e2eState.aiRequests.length).toBe(1);
	await expect.poll(() => e2eState.aiRequests[0]?.messages?.at(-1)).toMatchObject({
		role: "user",
	});
	const sentMessage = e2eState.aiRequests[0].messages.at(-1);
	expect(sentMessage.parts.find((part) => part.type === "text")?.text).toBe("Summarize this test fixture");
	await expect(page.getByText("E2E assistant reply: Summarize this test fixture", { exact: true })).toBeVisible({ timeout: 15_000 });
	const screenshotPath = path.join(
		path.dirname(fileURLToPath(import.meta.url)),
		"artifacts",
		"tanstack-ai-response.png",
	);
	await mkdir(path.dirname(screenshotPath), { recursive: true });
	await page.screenshot({ path: screenshotPath, fullPage: true });
	expect(runtimeErrors).toEqual([]);
});

test("pricing billing choice starts the selected pro checkout", async ({ page }) => {
	// The fixture member is on Pro. Put them on Free so the Pro card offers the upgrade.
	e2eState.subscriptions = e2eState.subscriptions.map((subscription) => ({ ...subscription, tier: "free" }));
	await addSessionCookie(page, "member");
	await page.goto("/pricing");
	await waitForReactHydration(page);
	await expect(page.getByRole("heading", { name: "Start free. Upgrade when it clicks." })).toBeVisible();
	await expect(page.getByText("Studio")).toHaveCount(0);
	await expect(page.getByText("Project Pack")).toHaveCount(0);
	const monthlyButton = page.getByRole("button", { name: "Monthly", exact: true });
	const yearlyButtonClass = await monthlyButton.getAttribute("class");
	await monthlyButton.click();
	await expect.poll(() => monthlyButton.getAttribute("class")).not.toBe(yearlyButtonClass);
	await page.getByRole("button", { name: "Upgrade", exact: true }).click();
	await expect(page).toHaveURL(/\/checkout\?tier=pro&period=monthly$/);
	await expect(page.getByRole("heading", { name: "E2E checkout" })).toBeVisible();
	await expect(page.getByText("pro monthly", { exact: true })).toBeVisible();
	await expect(e2eState.checkoutRequests).toEqual([
		{ userId: "e2e-user", tier: "pro", period: "monthly" },
	]);
});

test("advertising slots lead to a matching checkout and onboarding saves sponsor details", async ({ page }) => {
	await page.goto("/advertise");
	await waitForReactHydration(page);
	await expect(page.getByRole("heading", { name: "Advertise on Update Night" })).toBeVisible();
	await expect(page.getByText("$199", { exact: true })).toBeVisible();
	await expect(page.getByLabel("Kind of entry")).toHaveValue("tool");
	await expect(page.getByText("4 places left", { exact: true })).toBeVisible();
	// The category sponsor is the second plan, after the featured listing.
	await page.getByRole("button", { name: "Get started" }).nth(1).click();
	await expect(page).toHaveURL(/\/checkout\?sponsorshipSlot=starter$/);
	await expect(page.getByRole("heading", { name: "E2E checkout" })).toBeVisible();
	await expect(e2eState.sponsorshipCheckoutRequests).toEqual([{ slot: "starter", kind: "tool" }]);

	await page.goto("/sponsorships/onboard?token=fixture-onboarding-token");
	const companyName = page.locator("#companyName");
	await waitForReactHandler(page, companyName);
	await companyName.fill("E2E Sponsor Co");
	await page.locator("#websiteUrl").fill("https://sponsor.example.test");
	await page.locator("#logoUrl").fill("https://sponsor.example.test/logo.png");
	await page.locator("#ctaText").fill("Try the demo");
	await page.locator("#ctaUrl").fill("https://sponsor.example.test/demo");
	await page.locator("#adCopy").fill("A deterministic sponsor message.");
	await page.getByRole("button", { name: "Submit", exact: true }).click();
	await expect.poll(() => e2eState.sponsorshipOnboardRequests).toHaveLength(1);
	await expect(page.getByText("Thanks, we have your details", { exact: true })).toBeVisible();
	await expect(e2eState.sponsorshipOnboardRequests[0]).toMatchObject({
		token: "fixture-onboarding-token",
		companyName: "E2E Sponsor Co",
		websiteUrl: "https://sponsor.example.test",
		ctaText: "Try the demo",
	});
	const screenshotPath = path.join(
		path.dirname(fileURLToPath(import.meta.url)),
		"artifacts",
		"tanstack-sponsorship-onboarding-complete.png",
	);
	await mkdir(path.dirname(screenshotPath), { recursive: true });
	await page.screenshot({ path: screenshotPath, fullPage: true });
});

test("success page shows the active subscription and its next-step link works", async ({ page }) => {
	await addSessionCookie(page, "member");
	await page.goto("/success?checkout_id=fixture-checkout");
	await waitForReactHydration(page);
	await expect(page.getByRole("heading", { name: "You're in." })).toBeVisible();
	await expect(page.getByText("Pro", { exact: true })).toBeVisible();
	await expect(page.getByText("Your Pro plan is active and ready to use.")).toBeVisible();
	await page.getByRole("link", { name: "Go" }).first().click();
	await expect(page).toHaveURL(/\/search(?:\?q=)?$/);
});

registerAdminTests();
