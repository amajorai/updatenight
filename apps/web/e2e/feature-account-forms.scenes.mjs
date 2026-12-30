// The four account forms and the security check in them (#283): sign in, sign
// up, a new password and the address that waits for its mail. The check passes,
// is slow, or fails, and the page stays usable meanwhile. The mail goes to a
// made-up service.

import { MAIL_HOST } from "./feature-account-forms.outside.mjs";
import { mongo } from "./real-site.stack.mjs";

const PASSWORD = "Correct-Horse-1230";
const FAILED = "The security check did not work.";
const BUSY_LIMIT_MS = 1500;

export const switches = {
	// Cloudflare's public key for tests; the build draws the check with it.
	NEXT_PUBLIC_TURNSTILE_SITE_KEY: "1x00000000000000000000AA",
	USESEND_API_KEY: "made-up",
	USESEND_URL: `https://${MAIL_HOST}`,
};

export async function prepare(site) {
	const Person = site.people.blank.constructor;
	const eve = new Person("Eve Unverified", "eve-waits");
	await eve.join();
	mongo(
		'db.user.updateOne({ email: "eve-waits@example.com" }, { $set: { emailVerified: false } })'
	);
	await eve.signIn();
	site.people.eve = eve;
}

/**
 * The site's service worker stays out of these scenes: behind it, WebKit asks
 * the real network for Cloudflare's script, past the made-up answers.
 */
const NO_WORKER = { serviceWorkers: "block" };

/** Writes down how the browser got Cloudflare's script. */
function logScript(page, view) {
	for (const event of ["request", "requestfinished", "requestfailed"]) {
		page.on(event, (request) => {
			if (request.url().includes("challenges.cloudflare.com")) {
				const why = request.failure()?.errorText ?? "";
				console.log(`check script ${view.name}: ${event} ${why}`);
			}
		});
	}
}

const setCheck = (page, how) =>
	page.evaluate((next) => {
		window.madeUpCheck = next;
	}, how);

/** The page answers a click and a scroll while the check runs. */
async function answersAtOnce(page, what) {
	const started = Date.now();
	await page.getByRole("heading", { level: 1 }).first().click();
	await page.mouse.wheel(0, 200);
	await page.evaluate(
		() => new Promise((resolve) => requestAnimationFrame(resolve))
	);
	const took = Date.now() - started;
	console.log(`${what}: the page answered in ${took} ms`);
	if (took > BUSY_LIMIT_MS) {
		throw new Error(`${what}: the page took ${took} ms to answer`);
	}
}

export const scenes = [
	{
		expected: ["/api/auth/sign-in/email answered 401"],
		name: "sign-in",
		play: async ({ context, open, page, shot }) => {
			await open("/login");
			await shot("1-sign-in");
			await page.getByPlaceholder("Email").fill("ada@example.com");
			await page.getByPlaceholder("Password").fill("Not-the-password-1");
			const send = page.getByRole("button", { exact: true, name: "Sign in" });
			await send.click();
			await page.waitForTimeout(1500);
			await shot("2-wrong-password");
			await page.getByPlaceholder("Password").fill(PASSWORD);
			await send.click();
			await page.waitForURL((url) => url.pathname !== "/login");
			await shot("3-signed-in");
			await context.clearCookies();
		},
	},
	{
		context: NO_WORKER,
		name: "check-fails",
		play: async ({ context, open, page, shot, view }) => {
			logScript(page, view);
			await context.addInitScript(() => {
				window.madeUpCheck = "fail";
			});
			for (const [name, address] of [
				["sign-in", "/login"],
				["sign-up", "/signup"],
				["password", "/forgot-password"],
			]) {
				await open(address);
				await page.getByText(FAILED).waitFor();
				await shot(`4-failed-${name}`);
				const tries = await page.evaluate(() => window.madeUpTries);
				await page.waitForTimeout(5000);
				if ((await page.evaluate(() => window.madeUpTries)) !== tries) {
					throw new Error(`${name}: the check goes on after it gave up`);
				}
				await setCheck(page, "pass");
				await page.getByRole("button", { name: "Try again" }).click();
				await page.getByText(FAILED).waitFor({ state: "hidden" });
				await shot(`5-again-${name}`);
			}
		},
	},
	{
		name: "sign-up",
		play: async ({ open, page, shot, view }) => {
			const handle = `form_${view.name.replace("-", "_")}`;
			await open("/signup");
			await shot("6-sign-up");
			await page.getByPlaceholder("Full name").fill("Fay Form");
			await page.getByPlaceholder("yourhandle").fill(handle);
			await page.getByPlaceholder("Email").fill(`${handle}@example.com`);
			await page.getByPlaceholder("Password").fill(PASSWORD);
			await shot("7-sign-up-filled");
			await page.getByRole("button", { name: "Create account" }).click();
			await page.waitForURL((url) => url.pathname !== "/signup");
			await page.waitForTimeout(1200);
			await shot("8-new-account");
		},
	},
	{
		name: "forgot-password",
		play: async ({ open, page, shot }) => {
			await open("/forgot-password");
			await shot("9-forgot");
			await page.getByPlaceholder("Email").fill("ada@example.com");
			await page.getByRole("button", { name: "Email me the link" }).click();
			await page.getByTestId("password-link-sent").waitFor();
			await shot("10-link-sent");
			await page.getByRole("button", { name: "Use another address" }).click();
			await page.getByPlaceholder("Email").waitFor();
			await shot("11-another-address");
		},
	},
	{
		as: "bo",
		context: NO_WORKER,
		name: "account-password",
		play: async ({ open, page, shot, view }) => {
			logScript(page, view);
			await open("/account");
			const methods = page.getByTestId("sign-in-methods");
			const change = methods.getByRole("button", { name: "Change password" });
			await change.scrollIntoViewIfNeeded();
			if (await page.evaluate(() => Boolean(window.turnstile))) {
				throw new Error("the check loads before anybody asks for it");
			}
			await shot("12-methods");
			await page.evaluate(() => {
				window.madeUpCheck = "slow";
			});
			await change.click();
			await shot("13-working");
			await answersAtOnce(page, "slow check");
			await page.getByText("Check your email").waitFor();
			await shot("14-sent");
			await setCheck(page, "fail");
			await change.click();
			await answersAtOnce(page, "failing check");
			await page.getByText("The email was not sent").waitFor();
			await change.scrollIntoViewIfNeeded();
			await shot("15-not-sent");
			await setCheck(page, "pass");
			await page.getByRole("button", { name: "Try again" }).first().click();
			await page.getByText("Check your email").first().waitFor();
			await shot("16-sent-again");
		},
	},
	{
		as: "eve",
		context: NO_WORKER,
		name: "verify-email",
		play: async ({ open, page, shot }) => {
			await open("/account");
			const panel = page.getByRole("region", { name: "Verify your email" });
			await panel.scrollIntoViewIfNeeded();
			await shot("17-verify");
			await page.evaluate(() => {
				window.madeUpCheck = "fail";
			});
			await panel
				.getByRole("button", { name: "Resend verification email" })
				.click();
			await shot("18-sending");
			await panel.getByRole("alert").waitFor();
			await shot("19-failed");
			await setCheck(page, "pass");
			await panel.getByRole("button", { name: "Try again" }).click();
			await panel.getByRole("status").waitFor();
			await shot("20-sent");
		},
	},
];
