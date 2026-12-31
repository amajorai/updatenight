// The rules of a team that no page shows by itself: who gets in, and the
// limits when requests arrive at the same moment (#577, #597, #600, #603,
// #632, #635). They go to the real API with a real MongoDB behind it.

import { mail } from "./feature-teams.outside.mjs";
import {
	addPage,
	ask,
	claimsOf,
	must,
	teamSteps,
} from "./feature-teams.steps.mjs";
import { mongo, mongoJson } from "./real-site.stack.mjs";

const ROUNDS = 8;
const MEMBERS = 20;
const OPEN_JOBS = 50;
const DOMAINS = 10;
const text = JSON.stringify;

/** Notes what is not as it should be, so one fault does not hide the next. */
function notes() {
	const wrong = [];
	return {
		wrong,
		is: (what, found, wanted) => {
			if (text(found) !== text(wanted)) {
				wrong.push(`${what}: ${text(found)}, not ${text(wanted)}`);
			}
		},
	};
}

const times = (count, make) =>
	Array.from({ length: count }, (_, at) => make(at));
const statuses = (answers) => answers.map(({ status }) => status).sort();

/** An invitation ends with the rights of its sender (#577, #632). */
async function senders({ is, people, team }) {
	const { kira, lena, milo, omar } = people;
	const shut = async (what, invitation) => {
		is(`${what}: the invitation`, team.invitations(lena), ["canceled"]);
		// Taking back can fail, so the way in is closed too.
		team.reopen(invitation.id);
		const { body, status } = await team.accept(lena, invitation.id);
		is(`${what}: joining`, [status, body.code], [400, "INVITATION_NOT_FOUND"]);
	};
	const removed = await team.join(kira, milo, "admin");
	const first = await team.invite(milo, lena);
	await team.remove(kira, removed);
	await shut("removed admin", first.body);

	team.reset();
	const demoted = await team.join(kira, milo, "admin");
	const second = await team.invite(milo, lena);
	await team.setRole(kira, demoted, "member");
	await shut("former admin", second.body);
	is("a member invites", (await team.invite(milo, omar)).status, 403);

	team.reset();
	await team.join(kira, milo, "admin");
	const third = await team.invite(milo, lena);
	await team.leave(milo);
	is("admin who left: again", (await team.invite(kira, lena)).status, 200);
	is("admin who left: list", team.invitations(lena), ["canceled", "pending"]);
	team.reopen(third.body.id);
	is(
		"admin who left: joining",
		(await team.accept(lena, third.body.id)).status,
		400
	);

	team.reset();
	await team.join(kira, milo, "admin");
	await team.join(milo, lena);
	is("an admin who stays: members", team.members(), 3);
	team.reset();
}

/** A mail that does not go out leaves no invitation behind (#507). */
async function mails({ is, people, team }) {
	const { kira, lena } = people;
	mail.refuses = true;
	const refused = await team.invite(kira, lena);
	mail.refuses = false;
	is(
		"mail refused",
		[refused.status, refused.body.code],
		[503, "EMAIL_NOT_SENT"]
	);
	const before = mail.sent.length;
	const sent = await team.invite(kira, lena);
	is("mail works again", sent.status, 200);
	is("invitations", team.invitations(lena), ["canceled", "pending"]);
	is("mails", mail.sent.length - before, 1);
	is("the link", text(mail.sent.at(-1)).includes(sent.body.id), true);
	team.reset();
}

/** A full team invites nobody, and never gets a member too many (#600, #603). */
async function fullTeam({ is, people, team }) {
	const { kira, lena, milo, omar } = people;
	const crowd = [lena, milo, omar];
	team.fillTo(MEMBERS);
	const before = mail.sent.length;
	const refused = await team.invite(kira, lena);
	is(
		"a full team invites",
		[refused.status, refused.body.code],
		[403, "ORGANIZATION_MEMBERSHIP_LIMIT_REACHED"]
	);
	is("a full team: invitations", team.invitations(lena), []);
	is("a full team: mails", mail.sent.length, before);

	team.reset();
	team.fillTo(MEMBERS - 1);
	const invitations = [];
	for (const person of crowd) {
		invitations.push((await team.invite(kira, person)).body.id);
	}
	for (const round of times(ROUNDS, (at) => at + 1)) {
		const joined = await Promise.all(
			crowd.map((person, at) => team.accept(person, invitations[at]))
		);
		is(`joining at once ${round}`, statuses(joined), [200, 403, 403]);
		is(`joining at once ${round}: members`, team.members(), MEMBERS);
		is(
			`joining at once ${round}: invitations`,
			crowd.flatMap((person) => team.invitations(person)).sort(),
			["accepted", "pending", "pending"]
		);
		team.takeOut(crowd);
		for (const id of invitations) {
			team.reopen(id);
		}
	}
	team.reset();
}

/** Number 0 is the job the team keeps (feature-teams.scenes.mjs). */
export const job = (at) => ({
	applyUrl: "https://example.com/apply",
	description:
		"You look after the kilns and the small website that shows how hot they are. We are three people and we answer our own mail.",
	location: "Osaka",
	remote: "remote",
	role: "engineering",
	stack: ["typescript"],
	title: `Kiln keeper ${at}`,
	type: "full-time",
});

/** Jobs that are posted or opened again at the same moment (#635). */
async function jobs({ is, orgId, people }) {
	const { kira } = people;
	const mine = `orgId: ${text(orgId)}`;
	const open = () =>
		mongoJson(
			`JSON.stringify(db.jobs.countDocuments({ ${mine}, status: "open" }))`
		);
	const post = (at) =>
		ask(kira, "POST", `/organizations/${orgId}/jobs`, job(at));
	const fill = () =>
		mongo(`db.jobs.deleteMany({ ${mine}, title: { $ne: "Kiln keeper 0" } });
			const one = db.jobs.findOne({ ${mine} });
			db.jobs.insertMany(Array.from({ length: ${OPEN_JOBS - 2} }, (_, at) => ({
				...one, _id: new ObjectId(), slug: "kiln-made-up-" + at, title: "Made up " + at })))`);
	is("the job of the team", open(), 1);
	for (const round of times(ROUNDS, (at) => at + 1)) {
		fill();
		const posted = statuses(await Promise.all(times(4, (at) => post(at + 1))));
		console.log(`jobs at once ${round}: ${posted}, open ${open()}`);
		is(`jobs at once ${round}: too many`, open() > OPEN_JOBS, false);
		is(
			`jobs at once ${round}: answers`,
			posted.every((status) => status === 201 || status === 409),
			true
		);
	}
	fill();
	const closed =
		mongoJson(`const rows = db.jobs.find({ ${mine}, slug: /made-up/ })
		.limit(4).toArray().map(({ _id }) => _id);
		const one = db.jobs.findOne({ ${mine} });
		db.jobs.insertMany(Array.from({ length: 4 }, (_, at) => ({
			...one, _id: new ObjectId(), slug: "kiln-more-" + at })));
		db.jobs.updateMany({ _id: { $in: rows } }, { $set: { status: "closed" } });
		JSON.stringify(rows.map(String))`);
	is("closed jobs: open", open(), OPEN_JOBS - 1);
	const reopened = await Promise.all(
		closed.map((id) =>
			ask(kira, "PATCH", `/organizations/${orgId}/jobs/${id}`, {
				status: "open",
			})
		)
	);
	console.log(`jobs opened again: ${statuses(reopened)}, open ${open()}`);
	is("jobs opened again: too many", open() > OPEN_JOBS, false);
	mongo(`db.jobs.deleteMany({ ${mine}, title: { $ne: "Kiln keeper 0" } })`);
	is("a job when there is room", (await post(1)).status, 201);
	mongo(`db.jobs.deleteMany({ ${mine}, title: { $ne: "Kiln keeper 0" } })`);
}

/** Domains that are added at the same moment (#635). */
async function domains({ is, orgId, people }) {
	const { kira } = people;
	const extra = `{ orgId: ${text(orgId)}, domain: /made-up/ }`;
	const count = () =>
		mongoJson(
			`JSON.stringify(db.domainverifications.countDocuments({ orgId: ${text(orgId)} }))`
		);
	const add = (name) =>
		ask(kira, "POST", `/organizations/${orgId}/domains`, {
			domain: `${name}.made-up.example`,
		});
	for (const round of times(ROUNDS, (at) => at + 1)) {
		mongo(`db.domainverifications.deleteMany(${extra})`);
		// Together with the team's own domain that is one below the limit.
		for (const at of times(DOMAINS - 2, (one) => one)) {
			await must(kira, "POST", `/organizations/${orgId}/domains`, {
				domain: `n${at}.made-up.example`,
			});
		}
		const added = statuses(
			await Promise.all(times(4, (at) => add(`at-once-${at}`)))
		);
		console.log(`domains at once ${round}: ${added}, held ${count()}`);
		is(`domains at once ${round}: too many`, count() > DOMAINS, false);
	}
	mongo(`db.domainverifications.deleteMany(${extra})`);
	is("a domain when there is room", (await add("room")).status, 201);
	mongo(`db.domainverifications.deleteMany(${extra})`);
}

/** Claims of one page: one stays, a colleague can take it over (#597, #635). */
async function claims({ is, orgId, people, team }) {
	const { kira, milo, root } = people;
	const claim = (person, slug, note) =>
		ask(person, "POST", `/brands/${slug}/claim`, { note, orgId });
	await team.join(kira, milo, "admin");
	for (const round of times(ROUNDS, (at) => at + 1)) {
		const slug = `kiln-claims-${round}`;
		const page = addPage(slug);
		const made = await Promise.all(
			[kira, milo, kira, milo].map((person) => claim(person, slug, "Ours"))
		);
		is(`claims at once ${round}`, statuses(made), [201, 409, 409, 409]);
		is(`claims at once ${round}: kept`, claimsOf(page).length, 1);
	}
	const slug = "kiln-taken-over";
	const page = addPage(slug);
	is("claim", (await claim(milo, slug, "From Milo")).status, 201);
	is("claim while its maker is there", (await claim(kira, slug)).status, 409);
	await team.leave(milo);
	const [open] = claimsOf(page);
	const approve = () =>
		ask(root, "POST", `/admin/brand-claims/${open.id}/approve`);
	is("approve a claim of somebody who left", (await approve()).status, 403);
	is("take over", (await claim(kira, slug, "From Kira")).status, 201);
	const [taken, ...others] = claimsOf(page);
	is(
		"taken over",
		[taken.id, taken.note, taken.status, others.length],
		[open.id, "From Kira", "pending", 0]
	);
	is("approve", (await approve()).status, 200);
	const { body } = await ask(null, "GET", `/brands/${slug}`);
	is("the page", [body.orgId, body.verified], [orgId, true]);
	mongo("db.brands.deleteMany({ slug: /^kiln-(claims|taken)/ })");
	team.reset();
}

/** Runs all of them and answers what was wrong. */
export async function playRules({ orgId, people }) {
	const { is, wrong } = notes();
	const team = teamSteps(orgId);
	const parts = { claims, domains, fullTeam, jobs, mails, senders };
	for (const [name, part] of Object.entries(parts)) {
		team.reset();
		try {
			await part({ is, orgId, people, team });
		} catch (error) {
			wrong.push(
				`${name} stopped: ${String(error.stack ?? error).slice(0, 600)}`
			);
		} finally {
			mail.refuses = false;
		}
	}
	return wrong;
}
