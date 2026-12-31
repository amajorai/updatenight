// What the scenes and the rules of feature-teams do again and again, through
// the real API. Only what has no public route (members who do not exist, a
// check that is due now) goes straight to the database.

import { DOMAIN } from "./feature-teams.outside.mjs";
import { API, mongo, mongoJson, WEB } from "./real-site.stack.mjs";

export const TEAM = { name: "Kiln Tools", slug: "kiln-tools" };
export const PAGE = "kiln-tools-page";
export const CRON_SECRET = "only-for-the-made-up-teams";
const text = JSON.stringify;
const emailOf = (person) => person.email;
const userOf = (person) =>
	`db.user.findOne({ email: ${text(emailOf(person))} })`;

const OBJECT_ID = /^[0-9a-f]{24}$/;
/** The id as the sign-in library stores it, or as words, as for invitations. */
const eitherId = (id) =>
	OBJECT_ID.test(id)
		? `{ $in: [${text(id)}, new ObjectId(${text(id)})] }`
		: text(id);

/** The id of the account, for the calls of an admin. */
export const userId = (person) =>
	mongoJson(`JSON.stringify(String(${userOf(person)}._id))`);

/** Asks the API as this person and answers the status and the body. */
export async function ask(person, method, route, body, headers = {}) {
	const answer = await fetch(`${API}/api${route}`, {
		body: body === undefined ? undefined : text(body),
		headers: {
			...(body === undefined ? {} : { "Content-Type": "application/json" }),
			Connection: "close",
			...(person && {
				Cookie: [...person.cookies].map(([k, v]) => `${k}=${v}`).join("; "),
			}),
			Origin: WEB,
			...headers,
		},
		method,
	});
	const words = await answer.text();
	try {
		return { body: JSON.parse(words), status: answer.status };
	} catch {
		return { body: words, status: answer.status };
	}
}

/** The same, for a step that has to work. */
export async function must(...asked) {
	const answer = await ask(...asked);
	if (answer.status >= 300) {
		throw new Error(
			`${asked[0]?.handle} ${asked[1]} ${asked[2]}: ${answer.status} ${text(answer.body)}`
		);
	}
	return answer.body;
}

export function teamSteps(orgId) {
	const team = eitherId(orgId);
	const invite = (from, person, role = "member") =>
		ask(from, "POST", "/auth/organization/invite-member", {
			email: emailOf(person),
			organizationId: orgId,
			role,
		});
	const accept = (person, invitationId) =>
		ask(person, "POST", "/auth/organization/accept-invitation", {
			invitationId,
		});
	return {
		accept,
		invite,
		/** Everybody but the owner goes, and every invitation. */
		reset: () =>
			mongo(`db.member.deleteMany({ organizationId: ${team}, role: { $ne: "owner" } });
				db.invitation.deleteMany({ organizationId: ${team} })`),
		/** The member's id, once they joined with an invitation of `from`. */
		join: async (from, person, role) => {
			const { body, status } = await invite(from, person, role);
			const joined = await accept(person, body.id);
			if (status !== 200 || joined.status !== 200) {
				throw new Error(
					`${person.handle} did not join: ${status} ${text(body)}, ${text(joined)}`
				);
			}
			return joined.body.member.id;
		},
		leave: (person) =>
			must(person, "POST", "/auth/organization/leave", {
				organizationId: orgId,
			}),
		remove: (from, memberId) =>
			must(from, "POST", "/auth/organization/remove-member", {
				memberIdOrEmail: memberId,
				organizationId: orgId,
			}),
		setRole: (from, memberId, role) =>
			must(from, "POST", "/auth/organization/update-member-role", {
				memberId,
				organizationId: orgId,
				role,
			}),
		members: () =>
			mongoJson(
				`JSON.stringify(db.member.countDocuments({ organizationId: ${team} }))`
			),
		/** The role of every member, in the order of the alphabet. */
		roles: () =>
			mongoJson(
				`JSON.stringify(db.member.find({ organizationId: ${team} }).toArray().map(({ role }) => role).sort())`
			),
		/** The status of every invitation to this person, oldest first. */
		invitations: (person) =>
			mongoJson(`JSON.stringify(db.invitation.find({ organizationId: ${team},
				email: ${text(emailOf(person))} }).sort({ $natural: 1 }).toArray()
				.map(({ status }) => status))`),
		reopen: (invitationId) =>
			mongo(`db.invitation.updateOne({ _id: ${eitherId(invitationId)} },
				{ $set: { status: "pending" } })`),
		/** Members who do not exist, until the team has this many. */
		fillTo: (count) =>
			mongo(`const one = db.member.findOne({ organizationId: ${team}, role: "owner" });
				const more = ${count} - db.member.countDocuments({ organizationId: ${team} });
				if (more > 0) db.member.insertMany(Array.from({ length: more }, () => ({
					...one, _id: new ObjectId(), role: "member",
					userId: typeof one.userId === "string" ? String(new ObjectId()) : new ObjectId(),
				})))`),
		takeOut: (people) =>
			mongo(`for (const user of [${people.map(userOf)}])
				db.member.deleteMany({ organizationId: ${team},
					userId: { $in: [user._id, String(user._id)] } })`),
	};
}

/** A publisher page. With a team it is claimed already. */
export function addPage(slug, more = {}) {
	return mongoJson(`JSON.stringify(String(db.brands.findOneAndUpdate(
		{ slug: ${text(slug)} },
		{ $set: { name: "Kiln Tools", description: "Tools for people who fire clay.",
			verified: false, website: ${text(`https://${DOMAIN}`)},
			createdAt: new Date(), updatedAt: new Date(), ...${text(more)} } },
		{ upsert: true, returnDocument: "after" })._id))`);
}

export const claimsOf = (brandId) =>
	mongoJson(`JSON.stringify(db.brandclaims.find({ brandId: new ObjectId(${text(brandId)}) })
		.sort({ _id: 1 }).toArray()
		.map(({ _id, note, status, userId }) => ({ id: String(_id), note, status, userId })))`);

export const domainRow = (orgId) =>
	mongoJson(
		`JSON.stringify(db.domainverifications.findOne({ orgId: ${text(orgId)}, domain: ${text(DOMAIN)} }))`
	);

/** Runs the daily check of the verified domains now, as the server does. */
export async function recheck(orgId) {
	mongo(`db.domainverifications.updateOne(
		{ orgId: ${text(orgId)}, domain: ${text(DOMAIN)}, status: "verified" },
		{ $set: { nextCheckAt: new Date(0) } })`);
	return await must(null, "POST", "/cron/domain-recheck", undefined, {
		"x-cron-secret": CRON_SECRET,
	});
}

/** Lets the team press "Check now" again at once. */
export const forgetLastCheck = (orgId) =>
	mongo(`db.domainverifications.updateMany({ orgId: ${text(orgId)} },
		{ $unset: { lastCheckedAt: 1 } })`);
