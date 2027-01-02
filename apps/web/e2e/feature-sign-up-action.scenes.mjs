// What a visitor pressed is done once they have an account (#724): Save, Like,
// Vote, Follow, Message and Reply, kept through the sign-up with its picks and
// through signing in. Once, on the page it was pressed on, and only for the
// person who pressed it. The buttons of GitHub and Google are looked at here
// and never pressed.

import assert from "node:assert/strict";
import { editorOf, REPLY, said } from "./feature-dock.steps.mjs";
import { addEntries, addOutlets } from "./feature-extra.data.mjs";
import { PASSWORD } from "./real-site.seed.mjs";
import { mongo, mongoJson, WEB } from "./real-site.stack.mjs";

const KEY = "un:pending-action";
const TOOL = "Paper Lantern";
const TOOL_PAGE = "/tools/paper-lantern";
const MAKER = "Paper Lantern Works";
const MAKER_PAGE = "/publishers/paper-lantern-works";
const SAVE_OFFER = `Save ${TOOL} and find it on every device.`;
const PLAIN_OFFER = "Post your progress. Meet the people who care.";
const GRIDS = [
	"Which tools do you love?",
	"What do you build with?",
	"Where do you read the news?",
];
const HALF_HOUR_MS = 30 * 60_000;
/** Longer than the page takes to do what it kept. */
const NOTHING_MS = 2500;
const LIKE = /^Like/;
const FOLLOW = /^Follow/;
const FOLLOWING = /^Following/;

/** A maker with one tool; answers the tool's id. */
function addTool() {
	return mongoJson(`
		const at = new Date(Date.now() - 50 * 86400000);
		const times = { createdAt: at, updatedAt: at };
		const brandId = db.brands.insertOne({
			name: "${MAKER}", slug: "paper-lantern-works", website: "https://example.com",
			description: "A made-up maker of one small tool.", verified: true, ...times,
		}).insertedId;
		const { insertedId } = db.entries.insertOne({
			kind: "tool", name: "${TOOL}", slug: "paper-lantern", brandId,
			tagline: "Keeps a light on while your tests run",
			description: "A made-up entry of the test site.",
			homepageUrl: "https://example.com/paper-lantern",
			categories: ["Developer Tools"], tags: ["agents"], pricing: "free",
			body: { overview: "It keeps a light on.", keyFeatures: ["Small"], gettingStarted: "Open it." },
			status: "published", source: { kind: "manual" }, viewCount: 0,
			publishedAt: at, sharedAt: at, ...times,
		});
		JSON.stringify(String(insertedId));
	`);
}

const idOf = (email) =>
	mongoJson(
		`JSON.stringify(String(db.user.findOne({ email: ${JSON.stringify(email)} })?._id))`
	);

/** May has an account, and is signed out in most scenes. */
export async function prepare({ people }) {
	addEntries();
	addOutlets();
	const Person = people.ada.constructor;
	const may = new Person("May Returner", "may-returner");
	await may.join();
	await may.profile();
	Object.assign(people, { may });
	return { may: idOf(may.email), tool: addTool() };
}

const mineOf = (userId) =>
	`{ userId: { $in: ["${userId}", new ObjectId("${userId}")] } }`;

const savesOf = (userId) =>
	mongoJson(`JSON.stringify(db.saves.countDocuments(${mineOf(userId)}))`);

/** May has saved, liked and followed nothing, as before the first view. */
function forget(userId) {
	mongo(`
		db.saves.deleteMany(${mineOf(userId)});
		const gone = { $pull: { likedBy: "${userId}" } };
		db.itemreactions.updateMany({}, gone);
		db.communityposts.updateMany({ likedBy: "${userId}" }, gone);
		db.launches.updateMany({ likedBy: "${userId}" }, gone);
	`);
}

const dialogOf = (page) => page.getByTestId("auth-dialog");

/** A guest's Save asks the server first, which says that it needs an account. */
const GUEST_SAVE = [
	"/api/library/saves answered 401",
	"/api/library/collections answered 401",
];

/**
 * The form under this heading, after moving from the other one: in the dialog,
 * or on its full page, which is what opens over a tool page.
 */
const formOf = (page, heading) =>
	page
		.locator('[data-testid="auth-dialog"], main')
		.filter({ has: page.getByRole("heading", { name: heading }) })
		.first();

const keptIn = (page) =>
	page.evaluate((key) => window.sessionStorage.getItem(key), KEY);

/** The bookmark of the tool, by the words a screen reader says. */
const bookmark = (page, saved) =>
	page
		.getByRole("button", {
			exact: true,
			name: saved ? `${TOOL} saved, open options` : `Save ${TOOL}`,
		})
		.filter({ visible: true })
		.first();

/** The sign-up dialog is open over the page and says what an account gives. */
async function offers(page, words) {
	await page.waitForURL((url) => url.pathname === "/signup");
	const dialog = dialogOf(page);
	await dialog.getByRole("heading", { name: "Create account" }).waitFor();
	await dialog.getByText(words, { exact: true }).waitFor();
	return dialog;
}

/** A form is not sent before this, and the test types faster than people. */
const checked = (form) =>
	form.getByText("Made-up security check passed").waitFor();

/** From the sign-up dialog to the sign-in one, and in as May. */
async function signIn(page, dialog, { email, words }) {
	await dialog.getByRole("link", { exact: true, name: "Sign in" }).click();
	await page.waitForURL((url) => url.pathname === "/login");
	const form = formOf(page, "Welcome back");
	await form.getByText(words, { exact: true }).waitFor();
	await form.getByPlaceholder("Email").fill(email);
	await form.getByPlaceholder("Password").fill(PASSWORD);
	await checked(form);
	await form.getByRole("button", { exact: true, name: "Sign in" }).click();
}

const backOn = (page, path) => page.waitForURL((url) => url.pathname === path);

/** Puts an action in this tab, as a page before this one did. */
const keep = (page, { age = 0, id, path }) =>
	page.evaluate(
		([key, kept]) => window.sessionStorage.setItem(key, kept),
		[
			KEY,
			JSON.stringify({
				action: { do: "save-entry", id, name: TOOL },
				at: Date.now() - age,
				path,
			}),
		]
	);

/** Nothing was saved, and nothing waits any more. */
async function nothingDone(page, userId, why) {
	await page.waitForTimeout(NOTHING_MS);
	assert.equal(await keptIn(page), null, `${why}: it still waits`);
	assert.equal(savesOf(userId), 0, `${why}: it was saved`);
}

/** The heart is filled: the button says it is pressed. */
const isPressed = (page) =>
	page
		.getByRole("main")
		.locator('button[aria-pressed="true"]')
		.filter({ visible: true })
		.first()
		.waitFor();

const pressLike = (page) =>
	page.getByRole("main").getByRole("button", { name: LIKE }).first().click();

/**
 * The other buttons, each pressed signed out by somebody with an account:
 * what the dialog says, and how the page shows that it was done.
 */
const PRESSES = [
	{
		done: `Following ${MAKER}`,
		holds: (page) =>
			page
				.getByRole("main")
				.getByRole("button", { name: FOLLOWING })
				.first()
				.waitFor(),
		name: "follow",
		offer: `Follow ${MAKER} and see new tools and news in your Following feed.`,
		path: () => MAKER_PAGE,
		press: (page) =>
			page
				.getByRole("main")
				.getByRole("button", { name: FOLLOW })
				.first()
				.click(),
	},
	{
		done: "Liked",
		holds: isPressed,
		name: "like-story",
		offer: "Like this story and say what you think of it.",
		path: (site) => `/news/${site.news}`,
		press: pressLike,
	},
	{
		done: "Liked",
		holds: isPressed,
		name: "like-post",
		offer: "Like this post, reply to it and follow who wrote it.",
		path: (site) => `/posts/${site.post}`,
		press: pressLike,
	},
	{
		done: "Vote counted",
		holds: (page) =>
			launch(page).locator('button[aria-pressed="true"]').waitFor(),
		name: "vote",
		offer: "Vote for this launch. Each member has one vote.",
		path: () => "/launches",
		press: (page) => launch(page).locator("button[aria-pressed]").click(),
	},
	{
		done: "You are signed in. Write your message.",
		holds: (page) =>
			page
				.getByRole("dialog")
				.getByRole("heading", { name: "Message Bo Harbour" })
				.waitFor(),
		name: "message",
		offer: "Message Bo Harbour and read the answer here.",
		path: () => "/people/bo-harbour",
		press: (page) =>
			page.getByRole("link", { exact: true, name: "Message" }).click(),
	},
	{
		done: "You are signed in. Write your reply.",
		holds: (page) => editorOf(page.locator(REPLY)).waitFor(),
		name: "reply",
		offer: "Write your reply and join the conversation.",
		path: (site) => `/posts/${site.post}`,
		press: (page) =>
			page
				.locator(REPLY)
				.getByRole("link", { name: "Sign up" })
				.first()
				.click(),
	},
];

/** The launch of Ada, which is open for votes today. */
function launch(page) {
	return page.getByRole("listitem").filter({ hasText: "Log Lantern" }).first();
}

/** The server says which one-tap ways in it has. */
const register = (page, providers) =>
	page.route("**/api/sign-in-providers", (route) =>
		route.fulfill({
			headers: {
				"access-control-allow-credentials": "true",
				"access-control-allow-origin": WEB,
			},
			json: { providers },
		})
	);

export const scenes = [
	{
		expected: GUEST_SAVE,
		name: "new-account",
		play: async ({ open, page, shot, stamp }) => {
			const handle = `nell_${stamp.split(" ").at(-1).replace("-", "_")}`;
			const email = `${handle}@example.com`;
			await open(TOOL_PAGE);
			await page.getByTestId("entry-account-note").waitFor();
			await shot("1-tool-signed-out");
			await bookmark(page, false).click();
			const dialog = await offers(page, SAVE_OFFER);
			await shot("2-sign-up-to-save");
			await dialog.getByPlaceholder("Full name").fill("Nell Newcomer");
			await dialog.getByPlaceholder("yourhandle").fill(handle);
			await dialog.getByPlaceholder("Email").fill(email);
			await dialog.getByPlaceholder("Password").fill(PASSWORD);
			await checked(dialog);
			await dialog.getByRole("button", { name: "Create account" }).click();
			await page.waitForURL((url) => url.pathname === "/onboarding");
			for (const name of GRIDS) {
				await page.getByRole("heading", { level: 1, name }).waitFor();
				await page.getByRole("button", { exact: true, name: "Skip" }).click();
			}
			await page
				.getByRole("heading", { level: 1, name: "Fill in your profile" })
				.waitFor();
			await shot("3-last-step");
			await page.getByRole("button", { exact: true, name: "Finish" }).click();
			await backOn(page, TOOL_PAGE);
			await said(page, `Saved ${TOOL}`);
			await bookmark(page, true).waitFor();
			await shot("4-saved");
			assert.equal(await page.getByTestId("entry-account-note").count(), 0);
			const userId = idOf(email);
			assert.equal(savesOf(userId), 1);
			assert.equal(await keptIn(page), null);
			// Once: taken away again, it stays away.
			forget(userId);
			await page.reload();
			await bookmark(page, false).waitFor();
			await nothingDone(page, userId, "after a reload");
		},
	},
	{
		name: "have-account",
		play: async ({ open, page, shot, site }) => {
			const { may } = site["sign-up-action"];
			forget(may);
			await open(`${TOOL_PAGE}?from=mail`);
			const note = page.getByTestId("entry-account-note");
			await note.getByRole("button", { name: `save ${TOOL}` }).click();
			const dialog = await offers(page, SAVE_OFFER);
			const { email } = site.people.may;
			await signIn(page, dialog, { email, words: SAVE_OFFER });
			await backOn(page, TOOL_PAGE);
			await said(page, `Saved ${TOOL}`);
			await bookmark(page, true).waitFor();
			await shot("5-back-and-saved");
			assert.equal(new URL(page.url()).search, "?from=mail");
			assert.equal(savesOf(may), 1);
		},
	},
	...PRESSES.map(({ done, holds, name, offer, path, press }) => ({
		name,
		play: async ({ open, page, shot, site }) => {
			forget(site["sign-up-action"].may);
			await site.people.may.call(
				"DELETE",
				"/follows/publisher/paper-lantern-works"
			);
			await open(path(site));
			await press(page);
			const dialog = await offers(page, offer);
			await shot(`6-${name}-1-offer`);
			const { email } = site.people.may;
			await signIn(page, dialog, { email, words: offer });
			await backOn(page, path(site));
			await said(page, done);
			await holds(page);
			await shot(`6-${name}-2-done`);
			assert.equal(await keptIn(page), null);
		},
	})),
	{
		expected: GUEST_SAVE,
		name: "sign-in-dialog",
		play: async ({ open, page, shot }) => {
			await open(TOOL_PAGE);
			await bookmark(page, false).click();
			const dialog = await offers(page, SAVE_OFFER);
			await dialog.getByRole("link", { exact: true, name: "Sign in" }).click();
			const form = formOf(page, "Welcome back");
			await form.getByText(SAVE_OFFER, { exact: true }).waitFor();
			await shot("7-sign-in-to-save");
			// And back: the offer stays.
			await form
				.getByRole("link", { exact: true, name: "Create account" })
				.click();
			await page.waitForURL((url) => url.pathname === "/signup");
			await formOf(page, "Create account")
				.getByText(SAVE_OFFER, { exact: true })
				.waitFor();
		},
	},
	{
		name: "back-to-the-tab",
		play: async ({ open, page }) => {
			for (const address of ["/login", "/signup"]) {
				await open(address);
				const email = page.getByPlaceholder("Email");
				await email.fill("nell@example.com");
				const field = await email.elementHandle();
				// The browser says this when the tab is looked at again.
				const asked = page.waitForResponse(/\/get-session/);
				await page.evaluate(() =>
					document.dispatchEvent(
						new Event("visibilitychange", { bubbles: true })
					)
				);
				await asked;
				await page.waitForTimeout(NOTHING_MS);
				assert.ok(
					await field.evaluate((one) => one.isConnected),
					`${address}: the form was taken away`
				);
				assert.equal(await email.inputValue(), "nell@example.com");
			}
		},
	},
	{
		expected: GUEST_SAVE,
		name: "changed-their-mind",
		play: async ({ context, open, page, site }) => {
			const { may } = site["sign-up-action"];
			forget(may);
			await open(TOOL_PAGE);
			await bookmark(page, false).click();
			await offers(page, SAVE_OFFER);
			await page.keyboard.press("Escape");
			await backOn(page, TOOL_PAGE);
			await dialogOf(page).waitFor({ state: "hidden" });
			// They sign in later, for something else.
			await context.addCookies(
				[...site.people.may.cookies].map(([name, value]) => ({
					name,
					url: WEB,
					value,
				}))
			);
			await page.reload();
			await bookmark(page, false).waitFor();
			await nothingDone(page, may, "after closing the dialog");
			// Nor does another sign-up page speak of it.
			await context.clearCookies();
			await open("/signup");
			await page.getByText(PLAIN_OFFER, { exact: true }).waitFor();
		},
	},
	{
		as: "may",
		name: "not-theirs",
		play: async ({ open, page, site }) => {
			const { may, tool } = site["sign-up-action"];
			forget(may);
			// An address says nothing that is done by itself.
			const words = new URLSearchParams({
				action: "save-entry",
				do: "save-entry",
				id: tool,
				[KEY]: JSON.stringify({
					action: { do: "save-entry", id: tool },
					at: Date.now(),
					path: TOOL_PAGE,
				}),
			});
			await open(`${TOOL_PAGE}?${words}#${words}`);
			await nothingDone(page, may, "from a link");
			await keep(page, { age: HALF_HOUR_MS + 1000, id: tool, path: TOOL_PAGE });
			await open(TOOL_PAGE);
			await page.waitForTimeout(NOTHING_MS);
			assert.equal(savesOf(may), 0, "too old: it was saved");
			await keep(page, { id: tool, path: TOOL_PAGE });
			await open("/news");
			await nothingDone(page, may, "on another page");
			// The same one, in time and on its page, is done.
			await keep(page, { id: tool, path: TOOL_PAGE });
			await open(TOOL_PAGE);
			await said(page, `Saved ${TOOL}`);
			assert.equal(savesOf(may), 1);
		},
	},
	{
		expected: GUEST_SAVE,
		name: "one-tap",
		play: async ({ open, page, shot }) => {
			const github = page.getByTestId("github-oauth-button");
			const google = page.getByTestId("google-oauth-button");
			const email = page.getByPlaceholder("Email");
			await register(page, ["github", "google"]);
			await open(TOOL_PAGE);
			await bookmark(page, false).click();
			await offers(page, SAVE_OFFER);
			await google.waitFor();
			const [left, right, field] = await Promise.all(
				[github, google, email].map((one) => one.boundingBox())
			);
			assert.equal(Math.round(left.y), Math.round(right.y), "not in one row");
			assert.ok(left.x < right.x, "GitHub is not first");
			assert.ok(field.y > left.y + left.height, "the email form is not below");
			await shot("8-github-and-google");
			await open("/login");
			await google.waitFor();
			await shot("9-login-page");
			await register(page, ["github"]);
			await open("/signup");
			await github.waitFor();
			assert.equal(await google.count(), 0, "Google, which is not registered");
			await shot("10-github-only");
			await register(page, []);
			await open("/signup");
			await email.waitFor();
			assert.equal(await github.count(), 0, "GitHub, which is not registered");
		},
	},
];
