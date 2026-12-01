// Shared state and helpers for public-admin.spec.mjs: the fixture app bindings
// loaded in beforeAll, the session cookie and the data grid and React helpers.

import { expect } from "playwright/test";
export let closeE2EApp;
export let resetE2EState;
export let e2eState;
export const APP_ORIGIN = "http://127.0.0.1:3101";
export const fixtureAvatarSvg =
	'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 40 40"><rect width="40" height="40" rx="20" fill="#d4d4d8"/><circle cx="20" cy="15" r="7" fill="#52525b"/><path d="M7 38c1-8 6-12 13-12s12 4 13 12" fill="#52525b"/></svg>';

export async function loadE2EApp() {
	const app = await import("./fixture-server.mjs");
	closeE2EApp = app.closeE2EApp;
	resetE2EState = app.resetE2EState;
	e2eState = app.e2eState;
}

export async function addSessionCookie(page, token) {
	await page.context().addCookies([
		{ name: "un_e2e_session", value: token, url: APP_ORIGIN },
	]);
}

export function gridBodyRows(page) {
	return page.getByRole("grid", { name: "Data grid" }).locator('[data-slot="grid-body"] [role="row"]');
}

export async function openGridRowMenu(page, text) {
	const row = gridBodyRows(page).filter({ hasText: text });
	await expect(row).toBeVisible();
	const cell = row.locator('[role="gridcell"]').nth(1);
	await waitForReactHandler(page, cell);
	await cell.click({ button: "right" });
	return row;
}

export async function waitForReactHydration(page) {
	await page.waitForFunction(() =>
		Array.from(document.querySelectorAll("button, input, textarea, a")).some((element) =>
			Object.keys(element).some((key) => key.startsWith("__reactProps$")),
		), null, { timeout: 15_000 });
}

export async function waitForReactHandler(page, locator) {
	await locator.waitFor({ state: "visible" });
	const element = await locator.elementHandle();
	await page.waitForFunction(
		(candidate) => candidate && Object.keys(candidate).some((key) => key.startsWith("__reactProps$")),
		element,
		{ timeout: 15_000 },
	);
}
