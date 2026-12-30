// Linked accounts of Pro (#136): link Bluesky and Mastodon, send a post there
// as well, see what went wrong and put it right, and unlink. Both networks
// are made up, so nothing is ever posted.

import assert from "node:assert/strict";
import {
	APP_PASSWORD,
	HANDLE,
	NO_SERVER,
	network,
	SERVER,
} from "./feature-social.outside.mjs";
import { mongo } from "./real-site.stack.mjs";

const MASTODON = `bo@${SERVER}`;
const LONG =
	"a-person-with-quite-a-long-name@a-server-with-quite-a-long-name-too.example";
const COPY_MS = 45_000;
const BO = 'String(db.user.findOne({ email: "bo-harbour@example.com" })._id)';

const subscription = (status) =>
	mongo(`db.subscriptions.updateOne(
		{ userId: db.user.findOne({ email: "bo-harbour@example.com" })._id },
		{ $set: { status: ${JSON.stringify(status)}, tier: "pro", updatedAt: new Date(),
			currentPeriodEnd: new Date(Date.now() ${status === "active" ? "+" : "-"} 20 * 86400000) },
			$setOnInsert: { createdAt: new Date() } }, { upsert: true })`);

export const prepare = () => subscription("active");

/** The limit of writes an hour is the same for all four views. */
const noLimit = () =>
	mongo("db.public_write_budgets.deleteMany({ _id: /social-link/ })");

const section = (page) => page.getByRole("region", { name: "Linked accounts" });

async function account(open, page) {
	noLimit();
	await open("/account");
	const part = section(page);
	await part.waitFor();
	await part.scrollIntoViewIfNeeded();
	return part;
}

/** Fails when a word of a saved sign-in reaches the browser. */
function watch(page) {
	const leaks = [];
	const reads = [];
	page.on("response", (response) => {
		if (!response.url().includes("/social-links")) {
			return;
		}
		reads.push(
			response
				.text()
				.then((text) => {
					if ([...network.secrets].some((word) => text.includes(word))) {
						leaks.push(response.url());
					}
				})
				.catch(() => null)
		);
	});
	return async () => {
		await Promise.all(reads);
		assert.deepEqual(leaks, [], "a saved sign-in went to the browser");
		const html = await page.content();
		assert.ok(![...network.secrets].some((word) => html.includes(word)));
	};
}

async function toMastodon(page, answer) {
	await page.getByLabel("Mastodon server").fill(`https://${SERVER}/`);
	await page.getByRole("button", { name: "Link Mastodon" }).click();
	await page.waitForURL(new RegExp(SERVER));
	await page.getByRole("link", { name: answer }).click();
	await page.waitForURL(/\/account/);
	await section(page).waitFor();
}

async function bluesky(page, password) {
	await page.getByLabel("Bluesky handle").fill(`@${HANDLE}`);
	await page.getByLabel("Bluesky app password").fill(password);
	await page.getByRole("button", { name: "Link Bluesky" }).click();
}

/** The editor of the dock at the bottom of the feed. */
async function compose(page, words) {
	const dock = page.locator("#compose");
	const pill = dock.getByRole("button").first();
	await pill.waitFor();
	for (let tries = 0; tries < 30; tries++) {
		if (await dock.getByRole("tab").count()) {
			break;
		}
		await pill.click({ timeout: 5000 }).catch(() => null);
		await page.waitForTimeout(300);
	}
	const editor = dock.locator("[contenteditable=true]");
	await editor.click();
	await editor.pressSequentially(words);
	return dock;
}

const row = (part, handle) =>
	part
		.getByRole("listitem")
		.filter({ hasText: `· ${handle}` })
		.first();

export const scenes = [
	{
		as: "ada",
		name: "free",
		play: async ({ open, page, shot }) => {
			const part = await account(open, page);
			await part.getByText("Linked accounts come with Pro.").waitFor();
			assert.equal(await page.getByLabel("Bluesky handle").count(), 0);
			await shot("free");
		},
	},
	{
		as: "bo",
		expected: ["bluesky answered 400", "bluesky answered 422"].concat(
			"mastodon/start answered 422",
			"mastodon/start answered 400",
			"mastodon/start answered 502"
		),
		name: "link",
		play: async ({ open, page, shot }) => {
			network.fail.clear();
			mongo(`db.linked_social_accounts.deleteMany({ userId: ${BO} });
				db.cross_post_jobs.deleteMany({ userId: ${BO} });`);
			const noLeaks = watch(page);
			const part = await account(open, page);
			await shot("1-nothing-linked");
			await bluesky(page, "my-main-password");
			await part.getByText("That is not an app password.").waitFor();
			await shot("2-main-password");
			await bluesky(page, "aaaa-bbbb-cccc-dddd");
			await part.getByText("Bluesky did not accept this handle").waitFor();
			await bluesky(page, APP_PASSWORD);
			await part.getByRole("link", { name: HANDLE }).waitFor();
			await shot("3-bluesky");
			await page.getByLabel("Mastodon server").fill(NO_SERVER);
			await page.getByRole("button", { name: "Link Mastodon" }).click();
			await part.getByText("does not answer like a Mastodon server").waitFor();
			await shot("4-no-server");
			await toMastodon(page, "Deny");
			await page.getByText("The link was not allowed").waitFor();
			await shot("5-denied");
			await toMastodon(page, "Authorize");
			await page.getByText("Mastodon account linked").waitFor();
			await part.getByRole("link", { name: MASTODON }).waitFor();
			assert.ok(!page.url().includes("social="));
			await shot("6-both");
			await noLeaks();
		},
	},
	{
		as: "bo",
		name: "post",
		play: async ({ open, page, shot, stamp, view }) => {
			network.sent.length = 0;
			const words = `The harbour lights are on ${stamp}`;
			await open("/");
			const dock = await compose(page, words);
			await dock.getByRole("button", { name: "Also on 2 accounts" }).click();
			await page.getByText("Also post to").waitFor();
			await shot("post-1-choice");
			await page.getByRole("checkbox", { name: MASTODON }).click();
			await page.keyboard.press("Escape");
			await dock.getByRole("button", { name: "Also on Bluesky" }).waitFor();
			await shot("post-2-one");
			await dock.getByRole("button", { name: "Also on Bluesky" }).click();
			await page.getByRole("checkbox", { name: MASTODON }).click();
			await page.keyboard.press("Escape");
			await dock.getByRole("button", { name: "Also on 2 accounts" }).waitFor();
			await dock.getByRole("button", { exact: true, name: "Post" }).click();
			await page.getByText(words).first().waitFor();
			const part = await account(open, page);
			await part.getByText("Recent posts to your accounts").waitFor();
			for (const handle of [HANDLE, MASTODON]) {
				await row(part, handle).getByText("Sent").waitFor({ timeout: COPY_MS });
			}
			await part
				.getByText("Recent posts to your accounts")
				.scrollIntoViewIfNeeded();
			await shot("post-3-sent", { fullPage: view.width < 500 });
			assert.deepEqual(network.sent.map((post) => post.to).sort(), [
				"bluesky",
				"mastodon",
			]);
			for (const { text } of network.sent) {
				assert.ok(text.includes(words) && text.includes("/posts/"), text);
			}
		},
	},
	{
		as: "bo",
		name: "trouble",
		play: async ({ open, page, shot, site, stamp }) => {
			mongo(`db.cross_post_jobs.deleteMany({ userId: ${BO} })`);
			network.sent.length = 0;
			network.fail.set("createRecord", 500);
			network.fail.set("/api/v1/statuses", 422);
			const { bo } = site.people;
			const { accounts } = await bo.call("GET", "/social-links/me");
			await bo.call("POST", "/community/feed", {
				body: `Fog in the harbour ${stamp}`,
				crossPostTo: accounts.map((one) => one.id),
			});
			const part = await account(open, page);
			const blue = row(part, HANDLE);
			const masto = row(part, MASTODON);
			await blue.getByText("Not confirmed").waitFor({ timeout: COPY_MS });
			await masto.getByText("Failed").waitFor({ timeout: COPY_MS });
			await blue.scrollIntoViewIfNeeded();
			await shot("trouble-1");
			network.fail.clear();
			await masto.getByRole("button", { name: "Retry" }).click();
			await masto.getByText("Sent").waitFor({ timeout: COPY_MS });
			await blue.getByRole("button", { name: "Send again" }).click();
			await page.getByText("Send this post again?").waitFor();
			await shot("trouble-2-again");
			await page.keyboard.press("Escape");
			await page
				.getByText("Send this post again?")
				.waitFor({ state: "hidden" });
			await blue.getByRole("button", { name: "It is there" }).click();
			await blue.getByText("Sent").waitFor();
			await shot("trouble-3-settled");
			assert.equal(network.sent.length, 1);

			// The member deleted the app password at Bluesky.
			network.fail.set("createSession", 401);
			await bo.call("POST", "/community/feed", {
				body: `Clear again ${stamp}`,
				crossPostTo: accounts
					.filter((one) => one.platform === "bluesky")
					.map((one) => one.id),
			});
			await account(open, page);
			await part
				.getByText("The sign-in no longer works.")
				.waitFor({ timeout: COPY_MS });
			await shot("trouble-4-link-again");
			network.fail.clear();
			await bluesky(page, APP_PASSWORD);
			await part
				.getByText("The sign-in no longer works.")
				.waitFor({ state: "hidden" });
		},
	},
	{
		as: "bo",
		expected: ["bluesky answered 409"],
		name: "five-and-unlink",
		play: async ({ open, page, shot, view }) => {
			mongo(`const one = db.linked_social_accounts.findOne({ userId: ${BO}, platform: "bluesky" });
				db.linked_social_accounts.deleteOne({ _id: one._id });
				[${JSON.stringify(LONG)}, "harbour@one.example", "harbour@two.example", "harbour@three.example"].forEach((handle, nr) => {
					const { _id, ...rest } = one;
					db.linked_social_accounts.insertOne({ ...rest, accountKey: "mastodon:https://made-up.example:" + nr, handle, platform: "mastodon", profileUrl: "https://made-up.example/@" + nr });
				});`);
			const part = await account(open, page);
			await part.getByRole("link", { name: LONG }).waitFor();
			await bluesky(page, APP_PASSWORD);
			await part.getByText("You can link up to 5 accounts.").waitFor();
			await shot("five-1", { fullPage: view.width < 500 });
			await part.getByRole("button", { name: `Unlink ${MASTODON}` }).click();
			await page.getByText(`Unlink ${MASTODON}?`).waitFor();
			await shot("five-2-unlink");
			await page.getByRole("button", { exact: true, name: "Unlink" }).click();
			await page.getByText("Unlinked", { exact: true }).waitFor();
			await part
				.getByRole("link", { name: MASTODON })
				.waitFor({ state: "detached" });
			assert.equal(network.tokens.size, 0, "the token still works");
			subscription("canceled");
			try {
				await account(open, page);
				await part.getByText("no longer go to these accounts").waitFor();
				await shot("five-3-no-pro");
			} finally {
				subscription("active");
			}
		},
	},
];
