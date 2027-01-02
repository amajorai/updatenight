// More of feature-teams.scenes.mjs: handing a team over and leaving it (#518,
// #538, #607), an invitation in the wrong account or in a new one (#549), a
// claim that cannot be sent (#551), the claims an admin sees (#495), and the
// answers of the API to a wrong id or about a poster who left (#625, #631).

import assert from "node:assert/strict";
import { row, said } from "./feature-dock.steps.mjs";
import { DOMAIN, mail } from "./feature-teams.outside.mjs";
import { job } from "./feature-teams.rules.mjs";
import {
	addPage,
	ask,
	must,
	TEAM,
	teamSteps,
	userId,
} from "./feature-teams.steps.mjs";
import { PASSWORD } from "./real-site.seed.mjs";
import { mongo, WEB } from "./real-site.stack.mjs";

const TEAM_PAGE = `/org/${TEAM.slug}`;
const VERIFY_LINK = /https?:\/\/[^\s"<>()]*\/confirm-email[^\s"<>()]*/;
const WRONG_ID = "abc";

/** A choice in the menu of a member. Answers the question after it. */
export async function choose(page, person, choice) {
	await page
		.getByRole("button", { name: `Actions for ${person.name}` })
		.click();
	await row(page, choice).click();
	const question = page.getByRole("alertdialog");
	await question.waitFor();
	return {
		answer: (name) => question.getByRole("button", { name }).click(),
		question,
	};
}

/** Two people with a team of their own, new in every view. */
async function newTeam({ people }, view) {
	const Person = people.blank.constructor;
	const ines = new Person("Ines Vale", `ines-${view.name}`);
	const theo = new Person("Theo Brandt", `theo-${view.name}`);
	for (const person of [ines, theo]) {
		await person.join();
		await person.profile();
	}
	const slug = `reed-works-${view.name}`;
	const { id } = await must(ines, "POST", "/auth/organization/create", {
		name: `Reed Works ${view.name}`,
		slug,
	});
	const team = teamSteps(id);
	await team.join(ines, theo);
	return { ines, slug, team, theo };
}

const signedIn = (context, person) =>
	context.addCookies(
		[...person.cookies].map(([name, value]) => ({ name, url: WEB, value }))
	);

/** A wrong id is the caller's mistake, not a fault of the server (#625). */
async function wrongIds({ kira, orgId }) {
	const calls = [
		["DELETE", `library/${WRONG_ID}`, undefined, 404],
		["PATCH", `library/${WRONG_ID}`, { note: "Made up" }, 404],
		["GET", `library/check?entryId=${WRONG_ID}`, undefined, 400],
		["POST", "library", { entryId: WRONG_ID }, 400],
		["DELETE", `tools/${WRONG_ID}`, undefined, 404],
		["POST", `tools/${WRONG_ID}/submit`, undefined, 404],
	];
	const wrong = [];
	for (const [method, route, body, wanted] of calls) {
		const { status } = await ask(
			kira,
			method,
			`/organizations/${orgId}/${route}`,
			body
		);
		if (status !== wanted) {
			wrong.push(`${method} ${route}: ${status}, not ${wanted}`);
		}
	}
	assert.deepEqual(wrong, []);
}

/** Who posted a job is verified while they are in the team (#631). */
async function poster({ kira, nia, orgId, team }) {
	team.reset();
	await team.join(kira, nia, "admin");
	const { slug } = await must(
		nia,
		"POST",
		`/organizations/${orgId}/jobs`,
		job(7)
	);
	const seen = async () => {
		const answer = await must(null, "GET", `/jobs/${slug}`);
		return [answer.job.posterVerified, answer.job.open];
	};
	try {
		assert.deepEqual(await seen(), [true, true]);
		await team.leave(nia);
		assert.deepEqual(await seen(), [false, true]);
	} finally {
		mongo(`db.jobs.deleteOne({ slug: ${JSON.stringify(slug)} })`);
	}
}

/** The one with an address on the domain of the team. */
export async function addColleague(people) {
	const nia = new people.blank.constructor("Nia Frost", "nia-frost");
	nia.email = `nia@${DOMAIN}`;
	await nia.join();
	await nia.profile();
	Object.assign(people, { nia });
}

export const moreScenes = [
	{
		name: "wrong-ids-and-posters",
		play: async ({ site, view }) => {
			// Nothing here depends on the size or the colours of a window.
			if (view.name === "1440-light") {
				const { orgId, team } = site.teams;
				const { kira, nia } = site.people;
				await wrongIds({ kira, orgId });
				await poster({ kira, nia, orgId, team });
			}
		},
	},
	{
		expected: ["answered 400", "console:"],
		name: "hand-over",
		play: async ({ context, open, page, shot, site, view }) => {
			const { ines, slug, team, theo } = await newTeam(site, view);
			const { lena, root } = site.people;
			await signedIn(context, ines);
			await open(`/org/${slug}?tab=members`);
			// The only owner cannot leave, and reads that leaving failed.
			const alone = await choose(page, ines, "Leave publisher team");
			await alone.answer("Leave team");
			await said(page, "Failed to leave the team");
			await shot("1-only-owner");
			// The question can be answered with no.
			const removal = await choose(page, theo, "Remove member");
			await removal.answer("Cancel");
			await removal.question.waitFor({ state: "hidden" });
			assert.equal(team.members(), 2);
			const handOver = await choose(page, theo, "Make owner");
			await shot("2-make-owner");
			await handOver.answer("Make owner");
			await said(page, "Role updated");
			await shot("3-two-owners");
			const leaving = await choose(page, ines, "Leave publisher team");
			await leaving.answer("Leave team");
			await page.waitForURL((url) => url.pathname === "/");
			assert.deepEqual(team.roles(), ["owner"]);
			// Theo is the only owner now, so the account has to stay (#538).
			const joined = await team.join(theo, lena);
			const remove = () => ask(root, "DELETE", `/admin/users/${userId(theo)}`);
			const kept = await remove();
			assert.equal(kept.status, 409, JSON.stringify(kept.body));
			assert.match(kept.body.error, /only owner of a team/);
			assert.ok(kept.body.error.includes(`Reed Works ${view.name}`));
			assert.deepEqual(team.roles(), ["member", "owner"]);
			await team.remove(theo, joined);
			const gone = await remove();
			assert.equal(gone.status, 200, JSON.stringify(gone.body));
		},
	},
	{
		as: "omar",
		expected: ["answered 40", "console:"],
		name: "wrong-account",
		play: async ({ open, page, shot, site }) => {
			const { kira, lena, omar } = site.people;
			const { team } = site.teams;
			team.reset();
			const { body } = await team.invite(kira, lena);
			const address = `/accept-invitation/${body.id}`;
			try {
				await open(address);
				await page
					.getByText("This invitation is for another account")
					.waitFor();
				await shot("1-wrong-account");
				await page.getByRole("button", { name: "Use another account" }).click();
				await page.waitForURL((url) => url.pathname === "/login");
				await page.getByPlaceholder("Email").fill(lena.email);
				await page.getByPlaceholder("Password").fill(PASSWORD);
				await page
					.getByRole("button", { exact: true, name: "Sign in" })
					.click();
				await page.waitForURL((url) => url.pathname === address);
				await page.getByRole("button", { name: "Join the team" }).click();
				await page.waitForURL((url) => url.pathname === TEAM_PAGE);
				await shot("2-joined");
				assert.equal(team.members(), 2);
			} finally {
				// The page ended that session.
				await omar.signIn();
			}
		},
	},
	{
		expected: ["answered 40", "console:"],
		name: "new-account",
		play: async ({ context, open, page, shot, site, view }) => {
			const { kira } = site.people;
			const { team } = site.teams;
			const Person = kira.constructor;
			const pia = new Person("Pia Lund", `pia-${view.name}`);
			team.reset();
			const { body } = await team.invite(kira, pia);
			await must(pia, "POST", "/auth/sign-up/email", {
				email: pia.email,
				name: pia.name,
				password: PASSWORD,
			});
			await pia.signIn();
			await signedIn(context, pia);
			const address = `/accept-invitation/${body.id}`;
			await open(address);
			await page.getByText("Confirm your email address first").waitFor();
			const before = mail.sent.length;
			// The newsletter field at the end of the page has the same button.
			await page
				.getByRole("button", { name: "Resend verification email" })
				.first()
				.click();
			await page.getByText(`Sent to ${pia.email}`).waitFor();
			await shot("1-confirm-first");
			const [sent, ...others] = mail.sent.slice(before);
			assert.equal(others.length, 0);
			const [link] = sent.text.match(VERIFY_LINK) ?? [];
			assert.ok(link, `no link in: ${sent.text}`);
			await open(link.slice(WEB.length));
			await page.getByRole("button", { name: "Confirm my email" }).click();
			await page.getByRole("link", { name: "Continue" }).click();
			await page.waitForURL((url) => url.pathname === address);
			await page.getByRole("button", { name: "Join the team" }).click();
			await page.waitForURL((url) => url.pathname === TEAM_PAGE);
			await shot("2-joined");
			assert.equal(team.members(), 2);
		},
	},
	{
		as: "lena",
		expected: ["request failed", "ERR_FAILED", "console:"],
		name: "claim-refused",
		play: async ({ open, page, shot, site }) => {
			const { kira, lena } = site.people;
			const { team } = site.teams;
			team.reset();
			await team.join(kira, lena);
			addPage("kiln-refused");
			const teams = "**/api/auth/organization/list*";
			await page.route(teams, (route) => route.abort());
			await open("/publishers/kiln-refused/claim");
			await page.getByText("We could not load your publisher teams.").waitFor();
			await shot("1-teams-not-loaded");
			await page.unroute(teams);
			await page.getByRole("button", { name: "Try again" }).click();
			await page.getByLabel("Publisher team").waitFor();
			await page.getByRole("button", { name: "Submit claim request" }).click();
			await said(page, "Only an owner or an admin of the team can claim");
			await shot("2-refused");
		},
	},
	{
		as: "root",
		name: "admin-claims",
		play: async ({ open, page, shot, site }) => {
			const { orgId, team } = site.teams;
			const slug = "kiln-listed";
			team.reset();
			mongo("db.brandclaims.deleteMany({})");
			addPage(slug, { name: "Kiln Listed" });
			await must(site.people.kira, "POST", `/brands/${slug}/claim`, {
				note: "Ours",
				orgId,
			});
			await open("/admin/brand-claims");
			const link = page.getByRole("link", { name: "Kiln Listed" });
			await link.waitFor();
			assert.equal(await link.getAttribute("href"), `/publishers/${slug}`);
			await shot("1-claims");
			mongo(`db.brands.deleteOne({ slug: ${JSON.stringify(slug)} })`);
			await open("/admin/brand-claims");
			await page.getByText("Publisher deleted").waitFor();
			await shot("2-publisher-deleted");
			mongo("db.brandclaims.deleteMany({})");
		},
	},
];
