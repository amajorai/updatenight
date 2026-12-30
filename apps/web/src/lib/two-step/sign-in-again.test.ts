import { describe, expect, it } from "bun:test";
import { fakeFetch } from "@/src/testing/fake-fetch";
import { subscribedBrowser } from "@/src/testing/subscribed-browser";
import { signInAgain } from "./sign-in-again";

const api = fakeFetch();
const browser = subscribedBrowser();

describe("signInAgain", () => {
	it("signs out like the account menu and opens the sign-in page", async () => {
		api.answer(() => Response.json({}));
		await signInAgain("/settings?tab=security", () =>
			Promise.resolve({ error: null })
		);
		expect(browser.subscribed).toBe(false);
		expect(browser.opened).toEqual([
			"/login?redirect=%2Fsettings%3Ftab%3Dsecurity",
		]);
	});

	it("stays on the page when the sign-out fails", async () => {
		api.answer(() => Response.json({}));
		const failed = signInAgain("/settings", () =>
			Promise.resolve({ error: { status: 500 } })
		);
		await expect(failed).rejects.toThrow("You are still signed in");
		expect(browser.subscribed).toBe(true);
		expect(browser.opened).toEqual([]);
	});
});
