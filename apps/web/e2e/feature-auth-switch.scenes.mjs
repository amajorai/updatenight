// A switch between sign in, create account and forgot password inside the
// dialog keeps the dialog and the page under it (#729). Tool, skill and MCP
// pages have a dialog of their own, which once made the router load /login as
// a full page.

import { mongo } from "./real-site.stack.mjs";

const PAGES = { mcp: "/mcp", skill: "/skills", tool: "/tools" };

function must(holds, message) {
	if (!holds) {
		throw new Error(message);
	}
}

export function prepare() {
	mongo(`
		const now = new Date();
		db.entries.insertMany(${JSON.stringify(Object.keys(PAGES))}.map((kind) => ({
			categories: ["Developer Tools"], createdAt: now, description: "Made up.",
			homepageUrl: "https://example.com/gate-" + kind, kind,
			name: "Gatehouse " + kind, pricing: "free", publishedAt: now, sharedAt: now,
			slug: "gatehouse-" + kind, source: { kind: "manual" }, status: "published",
			tagline: "Keeps a gate", tags: [], updatedAt: now, viewCount: 0,
		})));
	`);
}

export const scenes = Object.entries(PAGES).map(([kind, prefix]) => ({
	name: `over-a-${kind}-page`,
	play: async ({ open, page, shot }) => {
		const address = `${prefix}/gatehouse-${kind}`;
		await open(address);
		// Gone after a full load, whatever it shows.
		await page.evaluate(() => {
			window.stillHere = true;
		});
		await page.locator('a[href^="/login"]:visible').first().click();
		const dialog = page.getByTestId("auth-dialog");
		const shows = async (heading, path) => {
			await dialog.getByRole("heading", { name: heading }).waitFor();
			must(
				new URL(page.url()).pathname === path,
				`${heading} is at ${page.url()}`
			);
			must(
				await page.evaluate(() => window.stillHere === true),
				`${heading} came with a full load`
			);
		};
		const follow = (name) => dialog.getByRole("link", { name }).click();

		await shows("Welcome back", "/login");
		await shot("1-sign-in");
		await follow(/^(Sign up|Create account)/);
		await shows("Create account", "/signup");
		await shot("2-create-account");
		await follow(/^(Sign in|Log in)/);
		await shows("Welcome back", "/login");
		await follow("Forgot password?");
		await shows(/password/i, "/forgot-password");
		await shot("3-forgot-password");

		// One step back leaves the dialog, however often the form changed.
		await page.goBack();
		await dialog.waitFor({ state: "hidden" });
		must(new URL(page.url()).pathname === address, `back at ${page.url()}`);
		must(
			await page.evaluate(() => window.stillHere === true),
			"going back loaded the page again"
		);
		// And forward opens the form that was last in it.
		await page.goForward();
		await shows(/password/i, "/forgot-password");
	},
}));
