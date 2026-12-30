import type { client } from "@updatenight/db";
import { accountId, removeAccountRows } from "@updatenight/db/account-removal";
import { removeTeam, soloTeamsOf } from "@updatenight/db/account-removal-teams";
import { accountRemovalSteps } from "./account-removal-steps";
import { removeDirectMessages } from "./message-removal";
import { freePublishersOf } from "./publisher-hooks";

type Database = ReturnType<typeof client.db>;

/**
 * Removes everything of an account that is about to be deleted. What happens
 * to each collection is written in packages/db/src/account-removal-table.ts.
 *
 * One step after the other, and a failure stops it: the account is still
 * there then, and every step does no harm when it runs again. The plan comes
 * first, so nobody pays for an account that is half gone.
 */
export async function removeAccountData(
	db: Database,
	userId: string
): Promise<void> {
	const id = accountId(userId);
	const steps = accountRemovalSteps();
	await steps.endPlan(id);
	await steps.removeLinked(id);
	await removeDirectMessages(db, id);
	for (const teamId of await soloTeamsOf(db, id)) {
		await freePublishersOf(db, teamId);
		await removeTeam(db, teamId);
	}
	await removeAccountRows(db, id);
}
