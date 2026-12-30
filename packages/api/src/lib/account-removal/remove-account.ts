import { auth } from "@updatenight/auth";
import { setAccountRemovalSteps } from "@updatenight/auth/account-removal-steps";
import { teamsLeftWithoutOwner } from "@updatenight/db/account-removal-teams";
import { connectedDb } from "../connected-db.ts";
import { removeFiles } from "./files.ts";
import { AccountKeptError } from "./kept-error.ts";
import { endPlan } from "./plan.ts";
import { removePosts } from "./posts.ts";
import { leaveProDiscord } from "./pro-discord.ts";
import { removeWebhookDeliveries } from "./webhooks.ts";

// The auth server runs these before it deletes an account (its `delete.before`
// hook), whichever way the deletion was asked for.
setAccountRemovalSteps({
	endPlan,
	removeLinked: async (userId) => {
		await leaveProDiscord(userId);
		await removeWebhookDeliveries(userId);
		// Posts before their photos, so no page shows a photo that is gone.
		await removePosts(userId);
		await removeFiles(userId);
	},
});

export interface RemovalRequest {
	/** The admin who asked. */
	actorId: string;
	/** Of the request: the auth server checks the admin's session again. */
	headers: Headers;
}

/** Why one account is still there. */
export interface RemovalFailure {
	error: string;
	id: string;
	name: string;
	status: 404 | 409 | 500;
}

const UNFINISHED =
	"The account is not deleted. Some of it may be gone already. Try again to finish.";

async function findName(userId: string): Promise<string | null> {
	const { User } = await connectedDb();
	try {
		const [user] = await User.find({ _id: userId })
			.select("name")
			.lean<{ name?: string }[]>();
		return user ? (user.name ?? "") : null;
	} catch (error) {
		// Not the shape of an id, so nobody has it.
		if (error instanceof Error && error.name === "CastError") {
			return null;
		}
		throw error;
	}
}

/** Refuses while a team with other members would be left without an owner. */
async function assertNoTeamLeft(userId: string): Promise<void> {
	const { client } = await connectedDb();
	const teams = await teamsLeftWithoutOwner(client.db(), userId);
	if (teams.length === 0) {
		return;
	}
	const names = teams.map((name) => `"${name}"`).join(", ");
	const which = teams.length === 1 ? "a team" : "teams";
	throw new AccountKeptError(
		`This account is the only owner of ${which} with other members: ${names}. First make another member the owner, under Members in the team settings, or delete the team. Then delete the account.`
	);
}

/**
 * What must be true before anything is touched. The auth server ends the
 * sessions of the account first, so a refusal has to come before it.
 */
async function assertRemovable(
	userId: string,
	name: string | null,
	actorId: string
): Promise<void> {
	if (name === null) {
		throw new AccountKeptError("This account does not exist.", 404);
	}
	if (userId === actorId) {
		throw new AccountKeptError("You can not delete your own account here.");
	}
	const { AdminMailAddress } = await connectedDb();
	if (await AdminMailAddress.exists({ userId })) {
		throw new AccountKeptError(
			"This admin has a mail address of the site. Remove it under Mail addresses first, then delete the account."
		);
	}
	await assertNoTeamLeft(userId);
	await endPlan(userId);
}

async function noteRemoval(userId: string, actorId: string): Promise<void> {
	const { AuditLog } = await connectedDb();
	try {
		await AuditLog.create({
			action: "user.delete",
			actorId,
			targetId: userId,
		});
	} catch (error) {
		// The account is gone, so this is no failed deletion.
		console.error(
			`[account-removal] deletion not in the audit log: ${error instanceof Error ? error.name : "error"}`
		);
	}
}

/** Deletes one account with everything in it; null when it is gone. */
export async function removeAccount(
	userId: string,
	{ actorId, headers }: RemovalRequest
): Promise<RemovalFailure | null> {
	let name: string | null = null;
	try {
		name = await findName(userId);
		await assertRemovable(userId, name, actorId);
		await auth.api.removeUser({ body: { userId }, headers });
	} catch (error) {
		const failure = { id: userId, name: name || userId };
		if (error instanceof AccountKeptError) {
			return { ...failure, error: error.message, status: error.status };
		}
		console.error(
			`[account-removal] not finished: ${error instanceof Error ? error.name : "error"}`
		);
		return { ...failure, error: UNFINISHED, status: 500 };
	}
	await noteRemoval(userId, actorId);
	return null;
}

/**
 * Deletes several accounts, one after the other. One that fails does not stop
 * the next; the answer names those that are still there.
 */
export async function removeAccounts(
	userIds: readonly string[],
	request: RemovalRequest
): Promise<RemovalFailure[]> {
	const failed: RemovalFailure[] = [];
	for (const userId of new Set(userIds)) {
		const failure = await removeAccount(userId, request);
		if (failure) {
			failed.push(failure);
		}
	}
	return failed;
}
