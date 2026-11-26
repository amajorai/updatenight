import { expect, test } from "playwright/test";
import { mkdir } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
let closeE2EApp;
let resetE2EState;
let e2eState;
const APP_ORIGIN = "http://127.0.0.1:3101";
const fixtureAvatarSvg =
	'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 40 40"><rect width="40" height="40" rx="20" fill="#d4d4d8"/><circle cx="20" cy="15" r="7" fill="#52525b"/><path d="M7 38c1-8 6-12 13-12s12 4 13 12" fill="#52525b"/></svg>';

test.beforeAll(async () => {
	const app = await import("./fixture-server.mjs");
	closeE2EApp = app.closeE2EApp;
	resetE2EState = app.resetE2EState;
	e2eState = app.e2eState;
}, 90_000);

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

async function addSessionCookie(page, token) {
	await page.context().addCookies([
		{ name: "un_e2e_session", value: token, url: APP_ORIGIN },
	]);
}

function gridBodyRows(page) {
	return page.getByRole("grid", { name: "Data grid" }).locator('[data-slot="grid-body"] [role="row"]');
}

async function openGridRowMenu(page, text) {
	const row = gridBodyRows(page).filter({ hasText: text });
	await expect(row).toBeVisible();
	const cell = row.locator('[role="gridcell"]').nth(1);
	await waitForReactHandler(page, cell);
	await cell.click({ button: "right" });
	return row;
}

async function waitForReactHydration(page) {
	await page.waitForFunction(() =>
		Array.from(document.querySelectorAll("button, input, textarea, a")).some((element) =>
			Object.keys(element).some((key) => key.startsWith("__reactProps$")),
		), null, { timeout: 15_000 });
}

async function waitForReactHandler(page, locator) {
	await locator.waitFor({ state: "visible" });
	const element = await locator.elementHandle();
	await page.waitForFunction(
		(candidate) => candidate && Object.keys(candidate).some((key) => key.startsWith("__reactProps$")),
		element,
		{ timeout: 15_000 },
	);
}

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

test("admin news grid filtering changes rendered rows and reset restores them", async ({
	page,
}) => {
	await page.goto("/admin/news");
	await expect(page.getByRole("heading", { name: "News" })).toBeVisible();

	const grid = page.getByRole("grid", { name: "Data grid" });
	const bodyRows = grid.locator('[data-slot="grid-body"] [role="row"]');
	await expect(bodyRows).toHaveCount(3, { timeout: 30_000 });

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
	await page.goto("/admin/news");
	await expect(page.getByRole("heading", { name: "News" })).toBeVisible();

	const grid = page.getByRole("grid", { name: "Data grid" });
	const bodyRows = grid.locator('[data-slot="grid-body"] [role="row"]');
	await expect(bodyRows).toHaveCount(3, { timeout: 30_000 });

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
	await page.getByRole("main").getByRole("button", { name: "Sign In" }).click();
	await expect(page.getByText("Invalid email or password")).toBeVisible();
	await expect(page).toHaveURL(/\/login\?/);

	await page.getByPlaceholder("Password").fill("correct-password");
	await page.getByRole("main").getByRole("button", { name: "Sign In" }).click();
	await expect(page).toHaveURL(/\/profile$/);
	await expect(page.getByRole("heading", { name: "E2E Member" })).toBeVisible();
	await expect(page.getByText("@e2e_member", { exact: true })).toBeVisible();
});

test("signup validation blocks invalid details and a valid signup creates the profile", async ({ page }) => {
	await page.goto("/signup?redirect=%2Fprofile");
	const submit = page.getByRole("button", { name: "Create Account" });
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
	await page.getByRole("menuitem", { name: "Create Organization" }).click();
	await page.getByRole("dialog", { name: "Create Organization" }).getByLabel("Name").fill("E2E Research Group");
	await page.getByRole("dialog", { name: "Create Organization" }).getByRole("button", { name: "Create" }).click();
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

test("pricing billing choice starts the selected studio checkout", async ({ page }) => {
	await addSessionCookie(page, "member");
	await page.goto("/pricing");
	await waitForReactHydration(page);
	await expect(page.getByRole("heading", { name: "Start free. Upgrade when it clicks." })).toBeVisible();
	const monthlyButton = page.getByRole("button", { name: "Monthly", exact: true });
	const yearlyButtonClass = await monthlyButton.getAttribute("class");
	await monthlyButton.click();
	await expect.poll(() => monthlyButton.getAttribute("class")).not.toBe(yearlyButtonClass);
	await page.getByRole("button", { name: "Upgrade", exact: true }).click();
	await expect(page).toHaveURL(/\/checkout\?tier=studio&period=monthly$/);
	await expect(page.getByRole("heading", { name: "E2E checkout" })).toBeVisible();
	await expect(page.getByText("studio monthly", { exact: true })).toBeVisible();
	await expect(e2eState.checkoutRequests).toEqual([
		{ userId: "e2e-user", tier: "studio", period: "monthly" },
	]);
});

test("advertising slots lead to a matching checkout and onboarding saves sponsor details", async ({ page }) => {
	await page.goto("/advertise");
	await waitForReactHydration(page);
	await expect(page.getByRole("heading", { name: "Reach 10,000+ AI developers" })).toBeVisible();
	await expect(page.getByText("4 slots available", { exact: true })).toBeVisible();
	await page.getByRole("button", { name: "Get started" }).first().click();
	await expect(page).toHaveURL(/\/checkout\?sponsorshipSlot=starter$/);
	await expect(page.getByRole("heading", { name: "E2E checkout" })).toBeVisible();
	await expect(e2eState.sponsorshipCheckoutRequests).toEqual([{ slot: "starter" }]);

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
	await expect(page.getByText("You're set!", { exact: true })).toBeVisible();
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

test("admin entries create and edit entries, publish a draft, and resolve its update request", async ({ page }) => {
	await addSessionCookie(page, "admin");
	await page.goto("/admin/entries");
	await expect(page.getByRole("heading", { name: "Entries" })).toBeVisible();
	const rows = gridBodyRows(page);
	await waitForReactHandler(page, page.getByRole("grid", { name: "Data grid" }));
	await expect(rows).toHaveCount(2, { timeout: 30_000 });

	const newEntryButton = page.getByRole("button", { name: /New entry/ });
	await waitForReactHandler(page, newEntryButton);
	await newEntryButton.click();
	const createDialog = page.getByRole("dialog", { name: "New entry" });
	await createDialog.locator("#f-name").fill("E2E Admin Created Tool");
	await createDialog.locator("#f-tagline").fill("Created through the admin form.");
	await createDialog.locator("#f-homepageUrl").fill("https://example.test/e2e-admin-created");
	await createDialog.locator("#f-status").selectOption("draft");
	await createDialog.getByRole("button", { name: "Create entry" }).click();
	await expect(rows).toHaveCount(3);
	await expect(rows.filter({ hasText: "E2E Admin Created Tool" })).toBeVisible();
	await expect.poll(() => e2eState.entries.find((entry) => entry.slug === "e2e-admin-created-tool")?.status).toBe("draft");

	let draftRow = await openGridRowMenu(page, "Admin Fixture Tool");
	await page.getByRole("menuitem", { name: "Edit full form" }).click();
	const editDialog = page.getByRole("dialog", { name: /Edit: Admin Fixture Tool/ });
	await editDialog.locator("#f-tagline").fill("Edited through the admin form.");
	await editDialog.getByRole("button", { name: "Save changes" }).click();
	await expect.poll(() => e2eState.entries.find((entry) => entry._id === "fixture-entry-draft")?.tagline).toBe("Edited through the admin form.");
	await expect(draftRow).toContainText("Edited through the admin form.");

	draftRow = await openGridRowMenu(page, "Admin Fixture Tool");
	await page.getByRole("menuitem", { name: "Publish" }).click();
	await expect.poll(() => e2eState.entries.find((entry) => entry._id === "fixture-entry-draft")?.status).toBe("published");
	await expect(draftRow).toContainText("Published");

	draftRow = await openGridRowMenu(page, "Admin Fixture Tool");
	await page.getByRole("menuitem", { name: "Update requests" }).click();
	const requestsDialog = page.getByRole("dialog", { name: /Update requests/ });
	await expect(requestsDialog.getByText("The listed price is out of date.")).toBeVisible();
	await requestsDialog.getByRole("button", { name: "Mark resolved" }).click();
	await expect.poll(() => e2eState.updateRequests.find((request) => request._id === "entry-request-1")?.status).toBe("resolved");
	await expect(requestsDialog.getByText("resolved", { exact: true })).toBeVisible();
});

test("admin brands create, upload, edit, and delete a brand", async ({ page }) => {
	await addSessionCookie(page, "admin");
	await page.goto("/admin/brands");
	await waitForReactHandler(page, page.getByRole("button", { name: "New brand" }));
	await expect(page.getByRole("heading", { name: "Brands" })).toBeVisible();
	await expect(page.getByText("No brands yet.")).toBeVisible();

	await page.getByRole("button", { name: "New brand" }).click();
	const createDialog = page.getByRole("dialog", { name: "New Brand" });
	await createDialog.locator("#b-name").fill("E2E Fixture Brand");
	await createDialog.locator("#b-website").fill("https://brand.example.test");
	await createDialog.locator("#b-desc").fill("Created by a browser regression flow.");
	await createDialog.getByRole("checkbox", { name: "Verified brand" }).click();
	await createDialog.getByRole("button", { name: "Create" }).click();

	let brandRow = page.locator("tbody tr").filter({ hasText: "E2E Fixture Brand" });
	await expect(brandRow).toBeVisible();
	await expect(brandRow).toContainText("e2e-fixture-brand");
	await expect.poll(() => e2eState.brands[0]).toMatchObject({
		name: "E2E Fixture Brand",
		slug: "e2e-fixture-brand",
		website: "https://brand.example.test",
		verified: true,
	});

	const chooserPromise = page.waitForEvent("filechooser");
	await brandRow.getByTitle("Upload logo").click();
	const chooser = await chooserPromise;
	await chooser.setFiles({ name: "brand.png", mimeType: "image/png", buffer: Buffer.from("e2e brand logo") });
	await expect.poll(() => e2eState.brands[0]?.logo).toBe("https://example.test/brands/e2e-fixture-brand.png");
	await expect(brandRow.getByRole("img", { name: "E2E Fixture Brand" })).toHaveAttribute("src", "https://example.test/brands/e2e-fixture-brand.png");

	await brandRow.getByRole("button").nth(1).click();
	const editDialog = page.getByRole("dialog", { name: "Edit Brand" });
	await editDialog.locator("#b-name").fill("E2E Updated Brand");
	await editDialog.getByRole("button", { name: "Save" }).click();
	brandRow = page.locator("tbody tr").filter({ hasText: "E2E Updated Brand" });
	await expect(brandRow).toBeVisible();
	await expect.poll(() => e2eState.brands[0]?.name).toBe("E2E Updated Brand");

	page.once("dialog", (dialog) => dialog.accept());
	await brandRow.getByRole("button").nth(2).click();
	await expect(page.getByText("E2E Updated Brand", { exact: true })).toHaveCount(0);
	await expect(e2eState.brands).toHaveLength(0);
});

test("admin request review changes the request status and pending count", async ({ page }) => {
	await addSessionCookie(page, "admin");
	await page.goto("/admin/requests");
	await waitForReactHandler(page, page.getByRole("button", { name: "Mark reviewed" }));
	await expect(page.getByRole("heading", { name: "Tool Requests" })).toBeVisible();
	await expect(page.getByText("1 pending · 1 total", { exact: true })).toBeVisible();
	await page.getByRole("button", { name: "Mark reviewed" }).click();
	await expect(page.getByText("reviewed", { exact: true })).toBeVisible();
	await expect.poll(() => e2eState.toolRequests[0]?.status).toBe("reviewed");
	await expect(page.getByText("0 pending · 1 total", { exact: true })).toBeVisible();
	await expect(page.getByRole("button", { name: "Mark reviewed" })).toHaveCount(0);
});

test("admin sponsorship cancellation changes the active sponsor to canceled", async ({ page }) => {
	const hydrationErrors = [];
	page.on("console", (message) => {
		if (message.type() === "error" && /hydration failed/i.test(message.text())) {
			hydrationErrors.push(message.text());
		}
	});
	await addSessionCookie(page, "admin");
	await page.goto("/admin/sponsorships");
	await waitForReactHydration(page);
	await expect(page.getByRole("heading", { name: "Sponsorships" })).toBeVisible();
	await expect(page.getByText("Fixture Sponsor", { exact: true })).toBeVisible();
	await expect(page.getByText("active", { exact: true })).toBeVisible();
	await page.getByRole("button", { name: "Cancel", exact: true }).click();
	await expect.poll(() => e2eState.sponsorshipCancelAttempts).toEqual([
		{ cookie: "un_e2e_session=admin", payload: { ids: ["sponsorship-1"] } },
	]);
	await expect.poll(() => e2eState.sponsorships.find((sponsorship) => sponsorship._id === "sponsorship-1")?.status).toBe("canceled");
	await expect(e2eState.sponsorshipCancelRequests).toEqual([{ ids: ["sponsorship-1"] }]);
	await expect(page.getByText("canceled", { exact: true })).toBeVisible();
	await expect(page.getByRole("button", { name: "Cancel", exact: true })).toHaveCount(0);
	const screenshotPath = path.join(
		path.dirname(fileURLToPath(import.meta.url)),
		"artifacts",
		"tanstack-admin-sponsorship-canceled.png",
	);
	await mkdir(path.dirname(screenshotPath), { recursive: true });
	await page.screenshot({ path: screenshotPath, fullPage: true });
	expect(hydrationErrors).toEqual([]);
});

test("admin user search, role, ban, session revoke, and account creation persist", async ({ page }) => {
	await addSessionCookie(page, "admin");
	await page.goto("/admin/users");
	await expect(page.getByRole("heading", { name: "Users" })).toBeVisible();
	await expect(gridBodyRows(page)).toHaveCount(3, { timeout: 30_000 });

	const createUserButton = page.getByRole("button", { name: "Create user" });
	await waitForReactHandler(page, createUserButton);
	await createUserButton.click();
	const createDialog = page.getByRole("dialog", { name: "Create user" });
	await createDialog.getByPlaceholder("Email").fill("created.admin-user@example.test");
	await createDialog.getByPlaceholder("Full name").fill("E2E Admin Created User");
	await createDialog.getByPlaceholder("Password").fill("correct-password");
	await createDialog.locator("select").selectOption("editor");
	await createDialog.getByRole("button", { name: "Create" }).click();
	await expect(gridBodyRows(page)).toHaveCount(4);
	await expect(createDialog).toBeHidden();
	await expect(page.locator('[data-slot="dialog-overlay"]')).toHaveCount(0);
	await expect(gridBodyRows(page).filter({ hasText: "created.admin-user@example.test" })).toBeVisible();
	await expect.poll(() => e2eState.users.find((user) => user.email === "created.admin-user@example.test")?.role).toBe("editor");

	const search = page.getByPlaceholder("Search by email…");
	await waitForReactHandler(page, search);
	await search.fill("member@example.test");
	const searchButton = page.getByRole("button", { name: "Search users" });
	await waitForReactHandler(page, searchButton);
	await expect(searchButton).toBeEnabled({ timeout: 30_000 });
	await searchButton.focus();
	await expect(searchButton).toBeFocused();
	await page.keyboard.press("Enter");
	await expect.poll(() => e2eState.userListQueries.at(-1)?.searchValue).toBe("member@example.test");
	const userRow = gridBodyRows(page).filter({ hasText: "E2E Member" });
	await expect(gridBodyRows(page)).toHaveCount(2);
	await expect(userRow).toBeVisible();

	await openGridRowMenu(page, "E2E Member");
	await expect(page.locator('[data-grid-popover]')).toBeVisible();
	await expect(page.getByRole("menuitem", { name: "Set role to editor" })).toBeVisible();
	await page.getByRole("menuitem", { name: "Set role to editor" }).click();
	await expect.poll(() => e2eState.users.find((user) => user.id === "e2e-user")?.role).toBe("editor");
	await expect(userRow).toContainText("Editor");

	await openGridRowMenu(page, "E2E Member");
	await expect(page.getByRole("menuitem", { name: "Ban user" })).toBeVisible();
	await page.getByRole("menuitem", { name: "Ban user" }).click();
	const banDialog = page.getByRole("dialog", { name: "Ban user" });
	await banDialog.getByPlaceholder("Reason for ban…").fill("E2E policy review");
	await banDialog.getByRole("button", { name: "Ban user" }).click();
	await expect.poll(() => e2eState.users.find((user) => user.id === "e2e-user")?.banned).toBe(true);
	await expect(userRow).toContainText("yes");

	await openGridRowMenu(page, "E2E Member");
	await expect(page.getByRole("menuitem", { name: "Unban" })).toBeVisible();
	await page.getByRole("menuitem", { name: "Unban" }).click();
	await expect.poll(() => e2eState.users.find((user) => user.id === "e2e-user")?.banned).toBe(false);
	await expect(userRow).toContainText("no");

	await openGridRowMenu(page, "E2E Member");
	await expect(page.getByRole("menuitem", { name: "View sessions" })).toBeVisible();
	await page.getByRole("menuitem", { name: "View sessions" }).click();
	const sessionsDialog = page.getByRole("dialog", { name: "Sessions" });
	await expect(sessionsDialog.getByText("TanStack E2E browser")).toBeVisible();
	await sessionsDialog.getByRole("button", { name: "Revoke" }).click();
	await expect(sessionsDialog.getByText("No active sessions.")).toBeVisible();
	await expect(e2eState.sessions.filter((session) => session.userId === "e2e-user")).toHaveLength(0);
	await sessionsDialog.locator('[data-slot="dialog-footer"]').getByRole("button", { name: "Close" }).click();
	await expect(sessionsDialog).toBeHidden();
	await expect(page.locator('[data-slot="dialog-overlay"]')).toHaveCount(0);

	await search.fill("admin@example.test");
	const adminSearchButton = page.getByRole("button", { name: "Search users" });
	await waitForReactHandler(page, adminSearchButton);
	await expect(adminSearchButton).toBeEnabled({ timeout: 30_000 });
	await adminSearchButton.focus();
	await expect(adminSearchButton).toBeFocused();
	await page.keyboard.press("Space");
	await expect.poll(() => e2eState.userListQueries.at(-1)?.searchValue).toBe("admin@example.test");
	await expect(gridBodyRows(page)).toHaveCount(1);
	await expect(gridBodyRows(page).first()).toContainText("admin@example.test");
});

test("admin bulk deletion removes the selected user and updates the grid", async ({ page }) => {
	await addSessionCookie(page, "admin");
	await page.goto("/admin/users");
	await expect(gridBodyRows(page)).toHaveCount(3, { timeout: 30_000 });
	const createUserButton = page.getByRole("button", { name: "Create user" });
	await waitForReactHandler(page, createUserButton);
	await createUserButton.click();
	const createDialog = page.getByRole("dialog", { name: "Create user" });
	await createDialog.getByPlaceholder("Email").fill("bulk-delete@example.test");
	await createDialog.getByPlaceholder("Full name").fill("Bulk Delete Fixture");
	await createDialog.getByPlaceholder("Password").fill("correct-password");
	await createDialog.getByRole("button", { name: "Create" }).click();
	await expect(gridBodyRows(page)).toHaveCount(4);
	await expect(createDialog).toBeHidden();
	await expect(page.locator('[data-slot="dialog-overlay"]')).toHaveCount(0);

	const search = page.getByPlaceholder("Search by email…");
	await waitForReactHandler(page, search);
	await search.fill("bulk-delete@example.test");
	const searchButton = page.getByRole("button", { name: "Search users" });
	await waitForReactHandler(page, searchButton);
	await expect(searchButton).toBeEnabled({ timeout: 30_000 });
	await searchButton.focus();
	await expect(searchButton).toBeFocused();
	await page.keyboard.press("Enter");
	await expect.poll(() => e2eState.userListQueries.at(-1)?.searchValue).toBe("bulk-delete@example.test");
	const deleteRow = gridBodyRows(page).filter({ hasText: "bulk-delete@example.test" });
	await expect(gridBodyRows(page)).toHaveCount(1);
	const deleteCheckbox = deleteRow.getByRole("checkbox");
	await deleteCheckbox.focus();
	await expect(deleteCheckbox).toBeFocused();
	await page.keyboard.press("Space");
	await expect(deleteCheckbox).toHaveAttribute("aria-checked", "true");
	await openGridRowMenu(page, "bulk-delete@example.test");
	await expect(page.locator('[data-grid-popover]')).toBeVisible();
	await expect(page.getByRole("menuitem", { name: "Delete rows" })).toBeVisible();
	await page.getByRole("menuitem", { name: "Delete rows" }).click();
	await expect.poll(() => e2eState.users.some((user) => user.email === "bulk-delete@example.test")).toBe(false);
	await expect(gridBodyRows(page)).toHaveCount(0);
	await expect(page.getByText("0 users", { exact: true })).toBeVisible();
});

test("admin scrape paste, import, image backfill, and purge produce fixture data changes", async ({ page }) => {
	await addSessionCookie(page, "admin");
	await page.goto("/admin/scrape");
	const paste = page.getByPlaceholder("Paste any text containing URLs — each URL is extracted and queued.");
	await waitForReactHandler(page, paste);
	await paste.fill("Try https://example.test/import-one and https://example.test/import-two, then repeat https://example.test/import-one");
	await expect(page.getByText("2 URLs detected", { exact: true })).toBeVisible();
	await page.getByRole("button", { name: "Queue 2 URLs" }).click();
	await expect(page.getByText("Done. 2 new entries extracted.")).toBeVisible({ timeout: 12_000 });
	await expect.poll(() => e2eState.rawSources.filter((source) => source.kind === "text-paste" && source.processed)).toHaveLength(2);
	await expect.poll(() => e2eState.entries.filter((entry) => entry.tagline === "Imported from text-paste")).toHaveLength(2);

	await page.getByRole("button", { name: "Import", exact: true }).first().click();
	await expect(page.getByText("1 imported", { exact: true })).toBeVisible();
	await expect.poll(() => e2eState.entries.filter((entry) => entry.tagline === "Imported from github")).toHaveLength(1);

	await page.getByRole("button", { name: "Backfill", exact: true }).click();
	await expect(page.getByText(/checked ·\s+\d+ updated/)).toBeVisible();
	await expect(e2eState.entries.filter((entry) => !entry.ogImage)).toHaveLength(0);

	page.once("dialog", (dialog) => dialog.accept());
	await page.getByRole("button", { name: "Purge all", exact: true }).click();
	await expect.poll(() => e2eState.rawSources).toHaveLength(0);
});
