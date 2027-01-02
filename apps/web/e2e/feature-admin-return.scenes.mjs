// The way back to an admin page after signing in (#379): with a second step
// that is set up on the way, with one that is asked for, with a sign-in that
// is too old to set one up, for a member, after a session that ended (#382),
// and with addresses of other sites. And back to an account page and to the
// page of a bookmark.

import assert from "node:assert/strict";
import { CHECK_KEY } from "./feature-account-forms.outside.mjs";
import {
	addPeople,
	ageSignIns,
	askForApp,
	atSetUp,
	atSignIn,
	landsOn,
	setUpApp,
	signIn,
} from "./feature-admin-return.steps.mjs";
import { pickedValue } from "./pick.mjs";
import { WEB } from "./real-site.stack.mjs";

export const prepare = addPeople;

/** The build has the security check or not for a whole part: here it does. */
export const switches = { NEXT_PUBLIC_TURNSTILE_SITE_KEY: CHECK_KEY };

/**
 * The site's service worker stays out: behind it, WebKit asks the real network
 * for the script of the check, past the made-up answers.
 */
const NO_WORKER = { serviceWorkers: "block" };

const RATING = "/admin/domain-rating";
const DRAFTS = "/admin/deals?status=draft&country=SG";
/** Read as an address, every one of these is, or hides, another site. */
const ELSEWHERE = [
	"/admin/..//example.com",
	"//example.com/admin",
	"/\\example.com/admin",
	"/%2e//example.com",
	"/%2F%2Fexample.com",
	"/%5Cexample.com",
	"/\t/example.com",
	"https://example.com/admin",
	"javascript:location.assign('https://example.com')",
];

const heading = (page, name) =>
	page.getByRole("heading", { exact: true, level: 1, name });

const seesRating = (page) => heading(page, "Domain rating").waitFor();

async function seesDrafts(page) {
	await heading(page, "Deals").waitFor();
	for (const [filter, value] of [
		["status", "draft"],
		["country", "SG"],
	]) {
		assert.equal(
			await pickedValue(page.locator(`#deals-filter-${filter}`)),
			value,
			`the ${filter} filter`
		);
	}
}

const INVITE = "/account/referrals";
const TOOLS = "/directory?type=tools&q=harbour";

/** What the open page may still ask right when the session is gone. */
const STILL_ASKED = [
	"/messages/unread answered 401",
	"/tool-requests/mine/new answered 401",
	"/api/library answered 401",
	"/newsletter/me answered 401",
];

const saved = (page) =>
	page.getByRole("button", { name: "I saved them" }).click();

export const scenes = [
	{
		context: NO_WORKER,
		expected: STILL_ASKED,
		name: "second-step",
		play: async ({ context, open, page, shot, site, view }) => {
			const admin = site["admin-return"][`new ${view.name}`];

			// The first sign-in sets the second step up.
			await open(RATING);
			await atSignIn(page, RATING);
			await signIn(page, admin);
			await atSetUp(page, RATING);
			await shot("1-set-up");
			const app = await setUpApp(page);
			await saved(page);
			await landsOn(page, RATING, seesRating);
			await shot("2-domain-rating");

			// The next one is asked for a code.
			await context.clearCookies();
			await open(DRAFTS);
			await atSignIn(page, DRAFTS);
			await signIn(page, admin);
			await page.getByTestId("sign-in-second-step").waitFor();
			await shot("3-code");
			await page
				.getByLabel("Code from your authenticator app")
				.fill(app.code());
			await landsOn(page, DRAFTS, seesDrafts);
			await shot("4-filtered-deals");
		},
	},
	{
		context: NO_WORKER,
		// The refusal of the set-up with the old sign-in.
		expected: ["/two-factor/enable answered 403"],
		name: "old-sign-in",
		play: async ({ open, page, shot, site, view }) => {
			const admin = site["admin-return"][`old ${view.name}`];
			await open(DRAFTS);
			await atSignIn(page, DRAFTS);
			await signIn(page, admin);
			await atSetUp(page, DRAFTS);

			// The sign-in gets too old while the page is open.
			ageSignIns(admin);
			await askForApp(page);
			const dialog = page.getByTestId("two-step-confirm");
			await dialog.waitFor();
			await shot("5-too-old-dialog");
			await dialog.getByRole("button", { name: "Sign in again" }).click();
			await atSignIn(page, DRAFTS);
			await signIn(page, admin);
			await atSetUp(page, DRAFTS);

			// It is too old when the page opens: the way leads over the set-up page.
			ageSignIns(admin);
			await page.reload();
			await atSetUp(page, DRAFTS);
			await page.getByText("Your sign-in is too old").waitFor();
			await shot("6-too-old-page");
			await page.getByRole("button", { name: "Sign in again" }).click();
			const setUp = `/account/two-step?next=${encodeURIComponent(DRAFTS)}`;
			await atSignIn(page, setUp);
			await signIn(page, admin);
			await atSetUp(page, setUp);
			await setUpApp(page);
			await saved(page);
			await landsOn(page, DRAFTS, seesDrafts);
		},
	},
	{
		context: NO_WORKER,
		name: "member",
		play: async ({ open, page, shot, site }) => {
			await open(RATING);
			await atSignIn(page, RATING);
			await signIn(page, site["admin-return"].member);
			await landsOn(page, RATING, () =>
				page.getByText("Admin access required").waitFor()
			);
			assert.equal(await heading(page, "Domain rating").count(), 0);
			await shot("7-member");
			await page
				.getByRole("button", { name: "Sign in with another account" })
				.click();
			await atSignIn(page, RATING);
			await signIn(page, site.people.root);
			await landsOn(page, RATING, seesRating);
		},
	},
	{
		as: "root",
		context: NO_WORKER,
		expected: STILL_ASKED,
		name: "ended",
		play: async ({ context, open, page, shot, site, view }) => {
			await open("/admin/entries");
			await heading(page, "Entries").waitFor();
			await context.clearCookies();
			const menu = view.width < 500 ? "Admin sections" : "Admin";
			await page
				.getByRole("navigation", { exact: true, name: menu })
				.getByRole("link", { exact: true, name: "Publishers" })
				.click();
			await atSignIn(page, "/admin/brands");
			await shot("8-session-ended");
			await signIn(page, site.people.root);
			await landsOn(page, "/admin/brands", () =>
				heading(page, "Publishers").waitFor()
			);
		},
	},
	{
		context: NO_WORKER,
		name: "account",
		play: async ({ open, page, shot, site }) => {
			await open(INVITE);
			await atSignIn(page, INVITE);
			await signIn(page, site["admin-return"].member);
			await landsOn(page, INVITE, () =>
				heading(page, "Invite friends").waitFor()
			);
			await shot("9-invite-friends");
		},
	},
	{
		context: NO_WORKER,
		// Nothing is saved for a visitor, and they have no folders.
		expected: [
			"/library/saves answered 401",
			"/library/collections answered 401",
		],
		name: "bookmark",
		play: async ({ open, page, shot, site }) => {
			await open(TOOLS);
			await page
				.getByRole("button", { name: /^Save Harbour tool/ })
				.filter({ visible: true })
				.first()
				.click();
			const signInLink = page
				.getByRole("dialog")
				.getByRole("link", { exact: true, name: "Sign in" });
			await signInLink.waitFor();
			await shot("10-bookmark");
			await signInLink.click();
			await atSignIn(page, TOOLS);
			await signIn(page, site["admin-return"].member);
			await landsOn(page, TOOLS, () =>
				page
					.getByText("Harbour tool 1")
					.filter({ visible: true })
					.first()
					.waitFor()
			);
		},
	},
	{
		context: NO_WORKER,
		// Some of these are pages of this site that do not exist.
		expected: ["answered 404"],
		name: "other-sites",
		play: async ({ open, page, site }) => {
			const stays = (value) =>
				assert.equal(new URL(page.url()).origin, WEB, `${value} left the site`);
			const [first, ...others] = ELSEWHERE.map((value) => ({
				login: `/login?redirect=${encodeURIComponent(value)}`,
				value,
			}));
			// The form decides in the browser, the page for who is signed in.
			await open(first.login);
			await signIn(page, site["admin-return"].member);
			// Loaded, or WebKit says that the next page interrupted this one.
			await page.waitForURL((url) => url.pathname !== "/login");
			await page.waitForLoadState("load");
			await page.waitForTimeout(1000);
			stays(first.value);
			for (const { login, value } of others) {
				await open(login);
				assert.notEqual(new URL(page.url()).pathname, "/login", value);
				stays(value);
			}
		},
	},
];
