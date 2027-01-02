// A publisher team and the people in it: who may join, what a page says when
// an invitation fails, what stays when an admin leaves, and the Verified badge
// while the website of the team is down (#507, #508, #577, #597, #600, #603,
// #632, #635), and each tab of the settings (#688). Mail only goes to the
// made-up service of this feature.

import assert from "node:assert/strict";
import { said } from "./feature-dock.steps.mjs";
import { addColleague, choose, moreScenes } from "./feature-teams.more.mjs";
import { DOMAIN, MAIL_HOST, mail, website } from "./feature-teams.outside.mjs";
import { job, playRules } from "./feature-teams.rules.mjs";
import {
	addPage,
	ask,
	CRON_SECRET,
	claimsOf,
	domainRow,
	forgetLastCheck,
	must,
	PAGE,
	recheck,
	TEAM,
	teamSteps,
} from "./feature-teams.steps.mjs";

const TEAM_PAGE = `/org/${TEAM.slug}`;
const JOB = job(0).title;
const NO_INVITATIONS = "No pending invitations.";

/** It counts all mails and jobs of its team, and needs its own secrets. */
export const alone = true;
export const switches = {
	CRON_SECRET,
	USESEND_API_KEY: "made-up",
	USESEND_URL: `https://${MAIL_HOST}`,
};

/** Puts the proof on the website and presses "Check now". */
async function prove({ kira, orgId }) {
	const { _id, token } = domainRow(orgId);
	Object.assign(website, { state: "up", token });
	forgetLastCheck(orgId);
	const id = _id.$oid ?? _id;
	const { found } = await must(
		kira,
		"POST",
		`/organizations/${orgId}/domains/${id}/check`
	);
	assert.equal(found, true, "the proof was not found");
}

export async function prepare({ people }) {
	const Person = people.blank.constructor;
	const all = {
		kira: new Person("Kira Holm", "kira-holm"),
		lena: new Person("Lena Marsh", "lena-marsh"),
		milo: new Person("Milo Reyes", "milo-reyes"),
		omar: new Person("Omar Lind", "omar-lind"),
	};
	for (const person of Object.values(all)) {
		await person.join();
		await person.profile();
	}
	Object.assign(people, all);
	await addColleague(people);
	const { kira } = all;
	const { id: orgId } = await must(
		kira,
		"POST",
		"/auth/organization/create",
		TEAM
	);
	addPage(PAGE, { orgId });
	await must(kira, "POST", `/organizations/${orgId}/domains`, {
		domain: DOMAIN,
	});
	await prove({ kira, orgId });
	await must(kira, "POST", `/organizations/${orgId}/jobs`, job(0));
	return { orgId, team: teamSteps(orgId) };
}

const sendInvitation = async (page, person) => {
	await page.getByPlaceholder("Email address").fill(person.email);
	await page.getByRole("button", { exact: true, name: "Invite" }).click();
};

/** What each tab of the settings shows, in the order they are pressed. */
const TABS = [
	["Members", (panel) => panel.getByText("Members (1)", { exact: true })],
	["Invitations", (panel) => panel.getByText(NO_INVITATIONS)],
	["Domains", (panel) => panel.getByText(DOMAIN, { exact: true })],
	["Jobs", (panel) => panel.getByText(JOB, { exact: true })],
	[
		"General",
		(panel) => panel.getByRole("button", { exact: true, name: TEAM.name }),
	],
];

export const scenes = [
	{
		as: "kira",
		name: "rules",
		play: async ({ site, view }) => {
			// Nothing here depends on the size or the colours of a window.
			if (view.name !== "1440-light") {
				return;
			}
			const wrong = await playRules({
				orgId: site.teams.orgId,
				people: site.people,
			});
			assert.equal(wrong.length, 0, `\n${wrong.join("\n")}`);
		},
	},
	{
		as: "kira",
		expected: ["answered 503", "console:"],
		name: "mail-refused",
		play: async ({ open, page, shot, site }) => {
			const { lena } = site.people;
			site.teams.team.reset();
			await open(`${TEAM_PAGE}?tab=invitations`);
			await page.getByText(NO_INVITATIONS).waitFor();
			mail.refuses = true;
			try {
				await sendInvitation(page, lena);
				await said(page, "The invitation email could not be sent");
			} finally {
				mail.refuses = false;
			}
			await shot("mail-refused");
			assert.equal(await page.getByText("Invite sent to").count(), 0);
			await page.reload();
			await page.getByText(NO_INVITATIONS).waitFor();
			await sendInvitation(page, lena);
			await said(page, `Invite sent to ${lena.email}`);
			await shot("mail-sent");
		},
	},
	{
		as: "kira",
		expected: ["answered 403", "console:"],
		name: "full-team",
		play: async ({ open, page, shot, site }) => {
			const { team } = site.teams;
			team.reset();
			// The page is open when the last place goes.
			await open(`${TEAM_PAGE}?tab=invitations`);
			team.fillTo(20);
			await sendInvitation(page, site.people.lena);
			await said(page, "This team has 20 members, the most a team can have");
			await shot("full-team");
			assert.deepEqual(team.invitations(site.people.lena), []);
			team.reset();
		},
	},
	{
		as: "kira",
		name: "admin-gone",
		play: async ({ open, page, shot, site }) => {
			const { kira, lena, milo } = site.people;
			const { team } = site.teams;
			team.reset();
			await team.join(kira, milo, "admin");
			const { body } = await team.invite(milo, lena);
			site.teams.closed = body.id;
			await open(`${TEAM_PAGE}?tab=members`);
			const question = await choose(page, milo, "Remove member");
			await shot("admin-question");
			await question.answer("Remove member");
			await said(page, "Member removed");
			await page.getByRole("tab", { name: "Invitations" }).click();
			await page.getByText(NO_INVITATIONS).waitFor();
			await shot("admin-gone");
			await page.reload();
			await page.getByText(NO_INVITATIONS).waitFor();
		},
	},
	{
		as: "kira",
		name: "tabs",
		play: async ({ open, page, shot, site }) => {
			site.teams.team.reset();
			await open(TEAM_PAGE);
			for (const [name, content] of TABS) {
				const tab = page.getByRole("tab", { exact: true, name });
				await tab.click();
				// The page has to follow the press, without a reload (#688).
				await content(page.getByRole("tabpanel")).first().waitFor();
				assert.equal(await tab.getAttribute("aria-selected"), "true", name);
				const value = name === "General" ? null : name.toLowerCase();
				assert.equal(new URL(page.url()).searchParams.get("tab"), value);
				await shot(`tab-${name.toLowerCase()}`);
			}
		},
	},
	{
		as: "lena",
		expected: ["answered 400", "console:"],
		name: "invitation-closed",
		play: async ({ open, page, shot, site }) => {
			const { closed, team } = site.teams;
			const gone = page.getByText("This invitation is no longer open");
			await open(`/accept-invitation/${closed}`);
			await gone.waitFor();
			await shot("invitation-closed");
			// Taking it back can fail: she still must not get in.
			team.reopen(closed);
			await open(`/accept-invitation/${closed}`);
			await gone.waitFor();
			const { status } = await team.accept(site.people.lena, closed);
			assert.equal(status, 400);
			assert.equal(team.members(), 1);
		},
	},
	{
		as: "milo",
		name: "leave",
		play: async ({ open, page, shot, site }) => {
			const { kira, lena, milo } = site.people;
			const { team } = site.teams;
			team.reset();
			await team.join(kira, milo, "admin");
			await team.invite(milo, lena);
			await open(`${TEAM_PAGE}?tab=members`);
			const question = await choose(page, milo, "Leave publisher team");
			await shot("leave-question");
			await question.answer("Leave team");
			await page.waitForURL((url) => url.pathname === "/");
			assert.deepEqual(team.invitations(lena), ["canceled"]);
			const again = await team.invite(kira, lena);
			assert.equal(again.status, 200, JSON.stringify(again.body));
		},
	},
	{
		name: "outage",
		play: async ({ open, page, shot, site }) => {
			const { orgId } = site.teams;
			const { kira } = site.people;
			const badge = page.getByTestId("publisher-verified");
			const listed = page.getByText(JOB, { exact: true });
			const looks = async (verified, picture) => {
				const state = verified ? "visible" : "hidden";
				await open("/jobs");
				await listed.first().waitFor({ state });
				await open(`/publishers/${PAGE}`);
				await page.getByRole("heading", { level: 1 }).waitFor();
				await badge.waitFor({ state });
				await shot(picture);
			};
			try {
				await prove({ kira, orgId });
				await looks(true, "1-verified");
				website.state = "down";
				for (let day = 1; day <= 4; day++) {
					const { checked, lapsed } = await recheck(orgId);
					assert.deepEqual([day, checked, lapsed], [day, 1, 0]);
				}
				await looks(true, "2-website-down");
				// A proof that was taken away still ends the badge.
				website.state = "gone";
				for (let day = 1; day <= 4; day++) {
					if ((await recheck(orgId)).lapsed === 1) {
						break;
					}
				}
				assert.equal(domainRow(orgId).status, "lapsed");
				await looks(false, "3-proof-gone");
				await prove({ kira, orgId });
				await looks(true, "4-verified-again");
			} finally {
				website.state = "up";
			}
		},
	},
	{
		as: "kira",
		name: "claim",
		play: async ({ open, page, shot, site, view }) => {
			const { kira, milo } = site.people;
			const { orgId, team } = site.teams;
			const slug = `kiln-claim-${view.name}`;
			const brand = addPage(slug);
			team.reset();
			await team.join(kira, milo, "admin");
			const first = await ask(milo, "POST", `/brands/${slug}/claim`, {
				note: "From Milo",
				orgId,
			});
			assert.equal(first.status, 201, JSON.stringify(first.body));
			await team.leave(milo);
			await open(`/publishers/${slug}/claim`);
			await page.getByLabel("Note").fill("From Kira");
			await shot("claim-form");
			await page.getByRole("button", { name: "Submit claim request" }).click();
			await said(page, "Claim submitted!");
			await shot("claim-sent");
			assert.deepEqual(
				claimsOf(brand).map(({ note, status }) => [note, status]),
				[["From Kira", "pending"]]
			);
		},
	},
	...moreScenes,
];
