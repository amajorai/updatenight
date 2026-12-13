// Sign in, sign up and password pages: a dialog over the page when a link in
// the app leads there, the full page on a direct load or a reload.

import assert from "node:assert/strict";
import { flow, pageForRole, webUrl } from "./admin-workflows.fixture.mjs";

const TOOLS_URL = () => `${webUrl}/tools`;

/** Marks the window, so a full page load (which drops the mark) shows. */
async function markWindow(page) {
	await page.evaluate(() => {
		window.__authDialogMark = true;
	});
}

async function assertSamePage(page) {
	assert.equal(
		await page.evaluate(() => window.__authDialogMark === true),
		true,
		"The page under the dialog must stay loaded"
	);
}

async function openToolsSignedOut(page) {
	await page.goto(TOOLS_URL(), { waitUntil: "domcontentloaded" });
	await page.waitForLoadState("networkidle");
	await page.getByRole("heading", { exact: true, name: "Tools" }).waitFor();
	await markWindow(page);
}

export function registerAuthDialogFlows() {
	flow(
		"opens sign in as a dialog over the page, keeps focus in it and closes back",
		async () => {
			const page = await pageForRole(undefined);
			await openToolsSignedOut(page);

			await page.getByRole("link", { name: "Sign in", exact: true }).click();
			await page.waitForURL(`${webUrl}/login`);
			const signIn = page.getByRole("dialog", { name: "Sign in" });
			await signIn.getByRole("heading", { name: "Welcome back" }).waitFor();
			await signIn.getByPlaceholder("Email").waitFor();
			await assertSamePage(page);

			for (let step = 0; step < 12; step += 1) {
				await page.keyboard.press("Tab");
				assert.equal(
					await page.evaluate(() =>
						Boolean(
							document.activeElement?.closest('[data-testid="auth-dialog"]')
						)
					),
					true,
					`Tab ${step + 1} must keep focus in the dialog`
				);
			}

			await page.keyboard.press("Escape");
			await page.waitForURL(TOOLS_URL());
			await signIn.waitFor({ state: "detached" });
			await page.getByRole("heading", { exact: true, name: "Tools" }).waitFor();
			await assertSamePage(page);

			await page.getByRole("link", { name: "Sign in", exact: true }).click();
			await page.waitForURL(`${webUrl}/login`);
			await signIn.getByRole("link", { name: "Sign up" }).click();
			await page.waitForURL(`${webUrl}/signup`);
			const signUp = page.getByRole("dialog", { name: "Create account" });
			await signUp.getByRole("heading", { name: "Create account" }).waitFor();

			// Switching forms replaced the history entry: closing goes back to
			// the page under the dialog, not to the login dialog.
			await signUp.getByRole("button", { name: "Close" }).click();
			await page.waitForURL(TOOLS_URL());
			await signUp.waitFor({ state: "detached" });
			await assertSamePage(page);

			// The browser's Back closes the dialog too.
			await page.getByRole("link", { name: "Sign in", exact: true }).click();
			await page.waitForURL(`${webUrl}/login`);
			await signIn.getByPlaceholder("Email").waitFor();
			// The page under the dialog keeps its rail, tab bar and footer.
			assert.equal(
				await page.locator("[data-shell]").getAttribute("data-shell"),
				"site"
			);
			await page.goBack();
			await page.waitForURL(TOOLS_URL());
			await signIn.waitFor({ state: "detached" });
			await assertSamePage(page);
		}
	);

	flow(
		"shows the sign in dialog as a bottom drawer at most half the screen on a phone",
		async () => {
			const page = await pageForRole(undefined);
			await page.setViewportSize({ height: 844, width: 390 });
			await openToolsSignedOut(page);

			await page
				.getByRole("navigation", { name: "Mobile navigation" })
				.getByRole("link", { name: "Sign in" })
				.click();
			await page.waitForURL(`${webUrl}/login`);
			const signIn = page.getByRole("dialog", { name: "Sign in" });
			await signIn.getByPlaceholder("Email").waitFor();
			// The sheet slides in; measure once it has settled.
			await page.waitForTimeout(500);
			const box = await signIn.boundingBox();
			assert.ok(box, "The dialog must be on screen");
			// The drawer floats 8px from the edges and is at most half the screen;
			// the form scrolls inside it.
			assert.equal(Math.round(box.x), 8);
			assert.equal(Math.round(box.width), 374);
			assert.equal(Math.round(box.y + box.height), 836);
			assert.ok(box.height <= 422, `Drawer is ${box.height}px tall`);

			// The title stays pinned at the top while the form scrolls under it.
			const header = signIn.getByTestId("auth-dialog-header");
			const headerBefore = await header.boundingBox();
			const scrolled = await signIn
				.locator('[data-slot="drawer-body"]')
				.evaluate((body) => {
					body.scrollTop = body.scrollHeight;
					return body.scrollTop;
				});
			assert.ok(scrolled > 0, "The form must scroll inside the drawer");
			await page.waitForTimeout(100);
			const headerAfter = await header.boundingBox();
			assert.ok(headerBefore && headerAfter, "The title must be on screen");
			assert.equal(Math.round(headerAfter.y), Math.round(headerBefore.y));

			await page.keyboard.press("Escape");
			await page.waitForURL(TOOLS_URL());
			await assertSamePage(page);
		}
	);

	flow(
		"loads the auth pages as full pages on a direct load and a reload",
		async () => {
			const page = await pageForRole(undefined);
			await page.goto(`${webUrl}/login`, { waitUntil: "domcontentloaded" });
			await page.waitForLoadState("networkidle");
			const main = page.getByRole("main");
			await main.getByRole("heading", { name: "Welcome back" }).waitFor();
			assert.equal(await page.getByTestId("auth-dialog").count(), 0);

			await page.reload({ waitUntil: "domcontentloaded" });
			await main.getByRole("heading", { name: "Welcome back" }).waitFor();
			assert.equal(await page.getByTestId("auth-dialog").count(), 0);

			// From a full auth page the other forms open as full pages too.
			await main.getByRole("link", { name: "Forgot password?" }).click();
			await page.waitForURL(`${webUrl}/forgot-password`);
			await main.getByRole("heading", { name: "Forgot password" }).waitFor();
			assert.equal(await page.getByTestId("auth-dialog").count(), 0);
		}
	);
}
