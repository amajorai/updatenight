// The account, profile and publisher pages when something is in the way (#430
// to #438): a plan that ended, a name that cannot be saved, a read that failed,
// a team that is full. Made-up people only; no payment service is asked.

import { mongo, mongoJson } from "./real-site.stack.mjs";

const NIA = "nia-accounts";
const ODO = "odo-accounts";
const TEAM = { name: "Copper Kettle Tools", slug: "copper-kettle-tools" };
const TAKEN = "odo_taken";
const FAILS = ["answered 500", "Something went wrong", "console:"];

const text = JSON.stringify;
const userOf = (handle) =>
	`db.user.findOne({ email: ${text(`${handle}@example.com`)} })`;

export async function prepare(site) {
	const Person = site.people.blank.constructor;
	const nia = new Person("Nia Accounts", NIA);
	const odo = new Person("Odo Accounts", ODO);
	for (const person of [nia, odo]) {
		await person.join();
	}
	await nia.profile();
	// Not public, so no list of another scene meets it while it is broken.
	await odo.profile({ isPublic: false });
	mongo(`db.user.updateOne({ _id: ${userOf(ODO)}._id },
		{ $set: { username: ${text(TAKEN)}, displayUsername: ${text(TAKEN)} } })`);
	const made = await odo.call("POST", "/auth/organization/create", TEAM);
	const organizationId = made?.id ?? made?.data?.id;
	for (const email of [`${NIA}@example.com`, "ran-out@example.com"]) {
		await odo.call("POST", "/auth/organization/invite-member", {
			email,
			organizationId,
			role: "member",
		});
	}
	mongo(`db.invitation.updateOne({ email: "ran-out@example.com" },
		{ $set: { expiresAt: new Date(Date.now() - 86400000) } })`);
	Object.assign(site.people, { nia, odo });
	return mongoJson(
		`JSON.stringify(String(db.invitation.findOne({ email: ${text(`${NIA}@example.com`)} })._id))`
	);
}

function setPlan(status) {
	mongo(`db.subscriptions.updateOne({ userId: ${userOf(NIA)}._id },
		{ $set: { tier: "pro", status: ${text(status)}, updatedAt: new Date() } },
		{ upsert: true })`);
}

const setInvitation = (status) =>
	mongo(`db.invitation.updateOne({ email: ${text(`${NIA}@example.com`)} },
		{ $set: { status: ${text(status)} } })`);

/** Fills the team up to its limit with members who do not exist. */
function fillTeam() {
	mongo(`const one = db.member.findOne({ userId: ${userOf(ODO)}._id })
			?? db.member.findOne({ userId: String(${userOf(ODO)}._id) });
		db.member.insertMany(Array.from({ length: 20 }, () => ({
			...one, _id: new ObjectId(), role: "member", madeUp: true,
			userId: typeof one.userId === "string" ? String(new ObjectId()) : new ObjectId(),
		})))`);
}

const emptyTeam = () => mongo("db.member.deleteMany({ madeUp: true })");

/** Stores Odo's profile under this id. Without one, the API cannot read it. */
const setProfileId = (id) =>
	mongo(`const one = db.builderprofiles.findOne({ handle: ${text(ODO)} });
		db.builderprofiles.deleteOne({ handle: ${text(ODO)} });
		db.runCommand({ insert: "builderprofiles", documents: [{ ...one, _id: ${id} }] })`);

const toast = (page, words) =>
	page.locator("[data-sonner-toast]").filter({ hasText: words }).first();

export const scenes = [
	{
		as: "nia",
		name: "ended-plan",
		play: async ({ open, page, shot }) => {
			setPlan("canceled");
			await open("/pricing");
			const signIn = page.locator('main a[href^="/login"]');
			await page.getByRole("button", { name: "Upgrade" }).first().waitFor();
			await shot("1-pricing");
			// Free is no link for them either: it is the plan they are on.
			if ((await signIn.count()) > 0) {
				throw new Error("a signed-in member is sent to the sign-in page");
			}
			await open("/account");
			const upgrade = page.getByRole("link", { exact: true, name: "Upgrade" });
			await upgrade.first().scrollIntoViewIfNeeded();
			await shot("2-account-plan");
		},
	},
	{
		as: "nia",
		expected: FAILS,
		name: "billing-page",
		play: async ({ open, page, shot }) => {
			setPlan("active");
			await page.route("**/api/auth/customer/portal*", (route) =>
				route.fulfill({ json: { message: "made up" }, status: 500 })
			);
			await open("/account");
			await page.getByRole("button", { name: "Manage subscription" }).click();
			await toast(page, "The billing page did not open").waitFor();
			await shot("3-billing-page");
		},
	},
	{
		as: "nia",
		name: "name-and-username",
		play: async ({ open, page, shot, view }) => {
			await open("/account");
			const edit = page.getByRole("button", { name: "Edit profile" });
			// The card with the person's domains has a Save button of its own.
			const save = page
				.getByRole("button", { exact: true, name: "Save" })
				.and(page.locator("[type=submit]"));
			const name = `Nia ${view.name}`;
			await edit.click();
			await page.getByLabel("Name", { exact: true }).fill(name);
			await save.click();
			await toast(page, "Profile updated").waitFor();
			await page.getByRole("main").getByText(name).first().waitFor();
			await shot("4-name-saved");
			await edit.click();
			await page.getByLabel("Name", { exact: true }).fill("   ");
			await save.click();
			await toast(page, "Enter your name.").waitFor();
			await page.getByLabel("Name", { exact: true }).fill(name);
			await page.getByLabel("Username").fill(TAKEN);
			await save.click();
			await toast(page, "That username is taken. Choose another.").waitFor();
			await shot("5-username-taken");
		},
	},
	{
		as: "odo",
		// The API has no followers to give for a page that is not public.
		expected: [...FAILS, "script error", `follows/person/${ODO} answered 404`],
		name: "own-page-fails",
		play: async ({ open, page, shot }) => {
			const id = mongoJson(
				`JSON.stringify(String(db.builderprofiles.findOne({ handle: ${text(ODO)} })._id))`
			);
			const retry = page.getByRole("button", { name: "Retry" });
			setProfileId("null");
			try {
				await open("/profile");
				await page.waitForURL((url) => url.pathname === "/people/me");
				await retry.waitFor();
				if ((await page.getByRole("dialog").count()) > 0) {
					throw new Error("a failed read offers the form for a first profile");
				}
				await shot("6-own-page-fails");
				await open(`/people/${ODO}`);
				await retry.waitFor();
				await shot("7-person-fails");
			} finally {
				setProfileId(`new ObjectId(${text(id)})`);
			}
			await retry.click();
			await page.getByRole("heading", { name: "Odo Accounts" }).waitFor();
			await shot("8-person-again");
			await open("/profile");
			await page.waitForURL((url) => url.pathname === `/people/${ODO}`);
		},
	},
	{
		// An old link leads to the person's page of today, tab and all (#444).
		name: "earlier-handle",
		play: async ({ open, page, shot, site }) => {
			const { nia } = site.people;
			const lands = async (asked, handle) => {
				await open(`/people/${asked}?tab=posts`);
				await page.waitForURL(
					({ pathname, search }) =>
						pathname === `/people/${handle}` && search === "?tab=posts"
				);
				await page.getByText(`@${handle}`).first().waitFor();
			};
			await nia.profile({ handle: "nia-renamed" });
			try {
				await lands(NIA, "nia-renamed");
				await shot("18-earlier-handle");
			} finally {
				await nia.profile();
			}
			await lands("nia-renamed", NIA);
		},
	},
	{
		expected: ["answered 404", "console:"],
		name: "nobody-here",
		play: async ({ open, page, shot }) => {
			await open("/people/nobody-has-this-handle");
			await page.getByText("Page not found").first().waitFor();
			await shot("9-nobody");
		},
	},
	{
		as: "odo",
		expected: FAILS,
		name: "publisher-fails",
		play: async ({ open, page, shot }) => {
			const read = "**/api/auth/organization/get-full-organization*";
			await page.route(read, (route) =>
				route.fulfill({ json: { message: "made up" }, status: 500 })
			);
			await open(`/org/${TEAM.slug}`);
			const retry = page.getByRole("button", { name: "Retry" });
			await retry.waitFor();
			await shot("10-publisher-fails");
			await page.unroute(read);
			await retry.click();
			await page.getByRole("heading", { name: TEAM.name }).waitFor();
			await shot("11-publisher-again");
		},
	},
	{
		as: "nia",
		expected: ["answered 40", "console:"],
		name: "publisher-of-others",
		play: async ({ open, page, shot }) => {
			await open(`/org/${TEAM.slug}`);
			await page.getByText("You are not on this publisher's team").waitFor();
			await shot("12-not-on-team");
			await open("/org/nobody-has-this-publisher");
			await page.getByText("Publisher not found").waitFor();
			await shot("13-no-publisher");
		},
	},
	{
		as: "odo",
		name: "invitation-ran-out",
		play: async ({ open, page, shot }) => {
			setInvitation("pending");
			await open(`/org/${TEAM.slug}?tab=invitations`);
			await page.getByText("Pending Invitations (1)").waitFor();
			await page.getByText("Has run out, invite them again").waitFor();
			await shot("14-invitations");
		},
	},
	{
		as: "odo",
		context: { serviceWorkers: "block" },
		expected: ["request failed", "ERR_FAILED", "console:"],
		name: "invite-not-sent",
		play: async ({ open, page, shot }) => {
			await page.route("**/api/auth/organization/invite-member*", (route) =>
				route.abort()
			);
			await open(`/org/${TEAM.slug}?tab=invitations`);
			await page.getByPlaceholder("Email address").fill("new@example.com");
			const invite = page.getByRole("button", { exact: true, name: "Invite" });
			await invite.click();
			await toast(page, "Could not reach Update Night. Try again.").waitFor();
			// The button is back, with the address still in its box.
			await invite.click();
			await shot("19-invite-not-sent");
		},
	},
	{
		as: "nia",
		expected: ["answered 40", "console:"],
		name: "join-refused",
		play: async ({ open, page, shot, site }) => {
			const address = `/accept-invitation/${site["account-pages"]}`;
			const join = page.getByRole("button", { name: "Join the team" });
			setInvitation("pending");
			await open(address);
			await join.waitFor();
			await shot("15-invitation");
			setInvitation("canceled");
			await join.click();
			await page.getByText("This invitation is no longer open").waitFor();
			await shot("16-taken-back");
			setInvitation("pending");
			fillTeam();
			try {
				await open(address);
				await join.click();
				await page.getByText("This team is full").waitFor();
				await shot("17-team-full");
			} finally {
				emptyTeam();
			}
		},
	},
];
