// What became of the tools somebody asked for (#727): the account menu says
// that there are answers, the page has each request with its state, a reason
// or the new page with its badge, and after a look nothing is new any more.

import { mongo, mongoJson } from "./real-site.stack.mjs";

const quoted = JSON.stringify;
const isPhone = (view) => view.width < 500;

function must(holds, message) {
	if (!holds) {
		throw new Error(message);
	}
}

/** Tove asked for four things and has two answers; Arvid asked for nothing. */
export async function prepare({ people }) {
	const Person = people.ada.constructor;
	const tove = new Person("Tove Lantern", "tove-lantern");
	const arvid = new Person("Arvid Lantern", "arvid-lantern");
	for (const person of [tove, arvid]) {
		await person.join();
		await person.profile();
	}
	Object.assign(people, { arvid, tove });
	return mongoJson(`
		const userId = String(db.user.findOne({ email: ${quoted(tove.email)} })._id);
		const at = (days) => new Date(Date.now() - days * 86400000);
		const entryId = db.entries.insertOne({
			kind: "mcp", name: "Lantern Ledger", slug: "lantern-ledger",
			tagline: "Keeps the books at night", description: "A made-up server of the test site.",
			homepageUrl: "https://example.com/lantern", categories: ["Developer Tools"],
			tags: ["books"], pricing: "free", status: "published",
			source: { kind: "manual" }, viewCount: 0,
			publishedAt: at(1), sharedAt: at(1), createdAt: at(1), updatedAt: at(1),
		}).insertedId;
		const asked = (days, more) => ({ userId, createdAt: at(days), updatedAt: at(days), ...more });
		db.toolrequests.insertMany([
			asked(4, {
				url: "https://example.com/lantern", name: "Lantern Ledger", kind: "mcp",
				status: "approved", decidedAt: at(1),
				entry: { entryId: String(entryId), kind: "mcp", name: "Lantern Ledger", slug: "lantern-ledger" },
			}),
			asked(3, {
				url: "https://example.com/lamp-shop", name: "Lamp shop", kind: "tool",
				status: "rejected", decidedAt: at(2),
				rejectionReason: "This is a shop for lamps, and the directory is for tools that help people build software.",
			}),
			asked(2, {
				url: "https://example.com/night-skill", name: "Night shift skill", kind: "skill",
				status: "pending", priority: true, priorityPaidAt: at(2),
			}),
			asked(1, { url: "https://example.com/wick", ogTitle: "Wick, a small timer", status: "pending" }),
		]);
		JSON.stringify({ userId });
	`);
}

const menuButton = (page, view) =>
	isPhone(view)
		? page.locator("nav button", { hasText: "You" })
		: page.getByRole("button", { name: /^Account menu/ }).first();

/** Only the menu leads here, in a list on a computer, a drawer on a phone. */
const menuRow = (page) => page.locator('a[href="/account/requests"]');

const card = (page, name) =>
	page.getByRole("listitem").filter({
		has: page.getByRole("heading", { level: 2, name }),
	});

/** The answers that nobody has looked at, once the page said so. */
async function unseen(page, userId) {
	const end = Date.now() + 10_000;
	for (;;) {
		const left = mongoJson(`JSON.stringify(db.toolrequests.countDocuments({
			userId: "${userId}", decidedAt: { $ne: null }, decisionSeenAt: null,
		}))`);
		if (left === 0 || Date.now() > end) {
			return left;
		}
		await page.waitForTimeout(500);
	}
}

export const scenes = [
	{
		as: "tove",
		name: "two-answers",
		play: async ({ open, page, shot, site, view }) => {
			const { userId } = site["tool-requests"];
			mongo(
				`db.toolrequests.updateMany({ userId: "${userId}" }, { $unset: { decisionSeenAt: 1 } })`
			);
			await open("/deals");
			const button = menuButton(page, view);
			await button.getByText("answers to your requests").waitFor({
				state: "attached",
			});
			await shot("1-something-is-new");
			await button.click();
			const row = menuRow(page);
			await row.waitFor();
			must(
				(await row.innerText()).includes("2"),
				"the row does not count the two answers"
			);
			await shot("2-menu");

			await row.click();
			await page
				.getByRole("heading", { level: 1, name: "Your requests" })
				.waitFor();
			const added = card(page, /Lantern Ledger/);
			await added.getByText("In the directory", { exact: true }).waitFor();
			await added.getByText("New", { exact: true }).waitFor();
			const refused = card(page, /Lamp shop/);
			await refused.getByText("Not added", { exact: true }).waitFor();
			await refused.getByText(/a shop for lamps/).waitFor();
			await card(page, /Night shift skill/)
				.getByText("Fast-track", { exact: true })
				.waitFor();
			await card(page, /Wick, a small timer/)
				.getByText("Waiting for review", { exact: true })
				.waitFor();
			await shot("3-your-requests");

			await added.getByText(/^Is this yours\?/).click();
			await added.getByRole("img").first().waitFor();
			await shot("4-the-badge");
			const left = await unseen(page, userId);
			must(left === 0, `${left} answers still count as new`);

			await open("/account/requests");
			await card(page, /Lamp shop/).waitFor();
			must(
				(await page.getByText("New", { exact: true }).count()) === 0,
				"an answer is new again on the second visit"
			);
			await card(page, /Lantern Ledger/)
				.getByRole("link", { name: "See its page" })
				.click();
			await page
				.getByRole("heading", { level: 1, name: "Lantern Ledger" })
				.waitFor();
		},
	},
	{
		as: "arvid",
		name: "no-requests",
		play: async ({ open, page, shot, view }) => {
			await open("/account/requests");
			await page.getByText("No requests yet").waitFor();
			await shot("1-nothing-yet");
			await page
				.getByRole("button", { name: "Request a tool" })
				.first()
				.click();
			await page.getByRole("dialog").waitFor();
			await shot("2-request-a-tool");
			await page.keyboard.press("Escape");
			await menuButton(page, view).click();
			await page
				.getByText(/^Sign out/)
				.first()
				.waitFor();
			must(
				(await menuRow(page).count()) === 0,
				"the menu has the row without a request"
			);
		},
	},
];
