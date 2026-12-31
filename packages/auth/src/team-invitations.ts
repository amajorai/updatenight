import {
	heldAs,
	type RemovalDatabase,
	rowsOf,
} from "@updatenight/db/account-removal";
import { APIError } from "better-auth/api";
import { isOwnerRole } from "./publisher-limit";

// Who gets into a publisher team by invitation, beyond what better-auth
// checks: the sender must still be allowed to invite, and there must be room.

/** Members a team can have. better-auth counts to the same number (index.ts). */
export const MEMBER_LIMIT = 20;

interface Invitation {
	inviterId: string;
	organizationId: string;
	role?: string | null;
}

/** The stored role can be a list, such as "admin,member". */
const isAdminRole = (role: unknown) =>
	String(role ?? "")
		.split(",")
		.some((one) => one.trim() === "admin");

/** Only an owner invites an owner; an admin invites everybody else. */
export function mayInvite(role: unknown, invitedAs?: unknown): boolean {
	return isOwnerRole(role) || (isAdminRole(role) && !isOwnerRole(invitedAs));
}

/**
 * Refuses an invitation whose sender left the team or may not send it any
 * more. The invitation page reads the code as "no longer open".
 */
export async function assertSenderMayInvite(
	db: RemovalDatabase,
	{ inviterId, organizationId, role }: Invitation
): Promise<void> {
	const sender = await db
		.collection("member")
		.find({ organizationId: heldAs(organizationId), userId: heldAs(inviterId) })
		.toArray();
	if (!sender.some((row) => mayInvite(row.role, role))) {
		throw new APIError("BAD_REQUEST", {
			code: "INVITATION_NOT_FOUND",
			message: "This invitation is no longer open. Ask for a new one.",
		});
	}
}

/** Takes back the open invitations a person sent for the team. */
export async function takeBackInvitations(
	db: RemovalDatabase,
	organizationId: string,
	inviterId: string
): Promise<void> {
	await db.collection("invitation").updateMany(
		{
			inviterId: heldAs(inviterId),
			organizationId: heldAs(organizationId),
			status: "pending",
		},
		{ $set: { status: "canceled" } }
	);
}

/** The invitation page reads this code as "This team is full". */
const teamIsFull = (message: string) =>
	new APIError("FORBIDDEN", {
		code: "ORGANIZATION_MEMBERSHIP_LIMIT_REACHED",
		message,
	});

const membersOf = (db: RemovalDatabase, organizationId: string) =>
	db
		.collection("member")
		.find({ organizationId: heldAs(organizationId) })
		.toArray();

/** Refuses to send an invitation that nobody could accept. */
export async function assertRoomToInvite(
	db: RemovalDatabase,
	organizationId: string
): Promise<void> {
	if ((await membersOf(db, organizationId)).length >= MEMBER_LIMIT) {
		throw teamIsFull(
			`This team has ${MEMBER_LIMIT} members, the most a team can have. Remove a member before you invite somebody.`
		);
	}
}

/**
 * better-auth counts the members before it adds one, so people who join at
 * the same moment can all find room. This counts again afterwards: whoever
 * came last beyond the limit goes out, and their invitation is open again.
 */
export async function keepWithinLimit(
	db: RemovalDatabase,
	invitation: { id: string; organizationId: string },
	memberId: string
): Promise<void> {
	const members = await membersOf(db, invitation.organizationId);
	const joined = members
		.map((row) => ({
			at: new Date(row.createdAt).getTime(),
			id: String(row._id),
		}))
		.sort((a, b) => a.at - b.at || a.id.localeCompare(b.id));
	if (joined.findIndex((row) => row.id === memberId) < MEMBER_LIMIT) {
		return;
	}
	await db.collection("member").deleteMany(rowsOf({ field: "_id" }, memberId));
	await db
		.collection("invitation")
		.updateMany(
			rowsOf({ field: "_id", where: { status: "accepted" } }, invitation.id),
			{ $set: { status: "pending" } }
		);
	throw teamIsFull(`This team already has ${MEMBER_LIMIT} members.`);
}
