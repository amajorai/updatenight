// Event webhooks on the account page (#124): add one, keep its secret, send a
// test, read the deliveries and remove it.

import { arrived, HOOKS } from "./feature-webhooks.outside.mjs";
import { mongo } from "./real-site.stack.mjs";

export const switches = {
	EVENT_WEBHOOKS_ENABLED: "true",
	EVENT_WEBHOOKS_SECRET_KEY: "only-for-the-test-site-on-this-machine-w",
};

/** One webhook with a past, and one that was turned off. */
export function prepare() {
	mongo(`
		const userId = String(db.user.findOne({ email: "ada@example.com" })._id);
		const now = Date.now();
		const row = (slot, more) => ({
			userId, slot, events: ["news.published", "entry.published"], secret: "v1:made-up",
			active: true, failureCount: 0, createdAt: new Date(now - 9 * 86400000), updatedAt: new Date(now), ...more,
		});
		const { insertedIds } = db.eventwebhooks.insertMany([
			row(0, { url: "https://${HOOKS}/night/a-long-address-that-has-no-spaces-in-it-and-goes-on-for-quite-a-while/index" }),
			row(1, { active: false, failureCount: 5, events: ["news.published"], url: "https://${HOOKS}/broken" }),
		]);
		db.eventwebhookdeliveries.insertMany([
			["delivered", 204, 1, null], ["failed", 500, 6, null], ["failed", null, 6, null], ["pending", 503, 2, new Date(now + 6 * 3600000)], ["pending", null, 0, new Date(now + 6 * 3600000)],
		].map(([status, responseCode, attempts, nextTryAt], nr) => ({
			subscriptionId: insertedIds[0], event: nr % 2 ? "entry.published" : "news.published",
			eventId: "made-up-" + nr, body: JSON.stringify({ id: "made-up-" + nr, title: "Made-up story" }),
			status, responseCode, attempts, nextTryAt,
			createdAt: new Date(now - nr * 3600000), updatedAt: new Date(now),
		})));
	`);
}

export const scenes = [
	{
		as: "ada",
		// An address on this machine is refused on purpose.
		expected: ["/api/event-webhooks answered 400"],
		name: "webhook",
		play: async ({ open, page, shot, view }) => {
			const url = `https://${HOOKS}/${view.name}`;
			await open("/account#account-webhooks");
			await page
				.getByRole("heading", { name: "Webhooks" })
				.scrollIntoViewIfNeeded();
			await shot("1-list");
			await page.getByRole("button", { name: "Add webhook" }).click();
			const sheet = page.getByRole("dialog");
			await shot("2-add");
			await sheet.getByLabel("Address").fill("https://localhost/hook");
			await sheet.getByRole("button", { name: "Add webhook" }).click();
			await sheet.getByRole("alert").waitFor();
			await shot("3-refused-address");
			await sheet.getByLabel("Address").fill(url);
			await sheet.getByRole("button", { name: "Add webhook" }).click();
			await page.getByText("Save your signing secret").waitFor();
			await shot("4-secret");
			await page.getByRole("button", { name: "I saved it" }).click();
			const row = page.getByRole("listitem").filter({ hasText: url });
			await row.getByRole("button", { name: "Send test" }).click();
			await page.waitForTimeout(1500);
			await shot("5-test-sent");
			const test = arrived.find((one) => one.path === `/${view.name}`);
			if (!test) {
				throw new Error("the test did not arrive");
			}
			console.log(`webhook headers: ${Object.keys(test.headers).join(" ")}`);
			await row.getByRole("button", { name: "Deliveries" }).click();
			await page.getByRole("dialog").getByText("Answer 204").waitFor();
			await shot("6-own-delivery");
			await page.keyboard.press("Escape");
			await page.getByRole("dialog").waitFor({ state: "hidden" });
			await page.getByRole("button", { name: "Deliveries" }).first().click();
			// New tools of the seed are sent too, and can push the made-up past out.
			const past = page.getByRole("dialog");
			await past
				.getByText("Answer 500")
				.or(past.getByText("Not sent yet"))
				.first()
				.waitFor();
			await shot("7-deliveries");
			await page.keyboard.press("Escape");
			await page.getByRole("dialog").waitFor({ state: "hidden" });
			await row.getByRole("button", { name: "Remove" }).click();
			await shot("8-remove");
			await page
				.getByRole("alertdialog")
				.or(page.getByRole("dialog"))
				.getByRole("button", { name: "Remove" })
				.click();
			await row.waitFor({ state: "hidden" });
		},
	},
];
