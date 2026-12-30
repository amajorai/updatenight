// A signed-in person while the server cannot say who they are (#443): the page
// says so and offers a retry. It never sends them to sign in. The cookie below
// makes the website's own check fail, see outside.preload.mjs.

import { WEB } from "./real-site.stack.mjs";

const FAILURE = "made-up-failure";
const NEEDS_ACCOUNT = ["/account", "/library", "/insights", "/launches/new"];

export const scenes = [
	{
		as: "bo",
		expected: [
			"answered 500",
			"Something went wrong",
			"console:",
			"script error",
		],
		name: "check-fails",
		play: async ({ context, open, page, shot }) => {
			const retry = page.getByRole("button", { name: "Retry" }).first();
			await context.addCookies([{ name: FAILURE, url: WEB, value: "session" }]);
			for (const address of NEEDS_ACCOUNT) {
				await open(address);
				await retry.waitFor();
				if (new URL(page.url()).pathname !== address) {
					throw new Error(`${address} sends a member to ${page.url()}`);
				}
			}
			await open("/account");
			await retry.waitFor();
			await shot("1-account-fails");
			// What anyone may read stays open.
			await open("/");
			await page.locator("main article, main li").first().waitFor();
			if ((await retry.count()) > 0) {
				throw new Error("the home page is closed while the check fails");
			}
			await shot("2-home-open");
			await open("/account");
			await retry.waitFor();
			await context.clearCookies({ name: FAILURE });
			await retry.click();
			await page.getByRole("button", { name: "Edit profile" }).waitFor();
			await shot("3-account-again");
		},
	},
	{
		name: "visitor",
		play: async ({ open, page }) => {
			await open("/account");
			await page.waitForURL((url) => url.pathname === "/login");
		},
	},
];
