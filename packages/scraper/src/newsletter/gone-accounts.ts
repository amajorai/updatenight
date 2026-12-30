import { NewsletterSubscriber, User } from "@updatenight/db";
import type { ReaderRow } from "./reader-state.ts";

/**
 * Takes the account off a reader row when that account was deleted, and
 * answers the row as it is then; null when the account still exists. It
 * gives the row to nobody: that still takes the proof of its address.
 *
 * Deleting an account frees its reader. This is for accounts deleted before
 * it did. The reader stays subscribed; only the edition made from what the
 * gone account liked is turned off, as the deletion does. The write names
 * the gone account, so a row that was linked again meanwhile stays as it is.
 */
export async function freeOfGoneAccount(
	row: ReaderRow
): Promise<ReaderRow | null> {
	const { _id, userId } = row;
	if (!userId || (await User.exists({ _id: userId }))) {
		return null;
	}
	const { matchedCount } = await NewsletterSubscriber.updateOne(
		{ _id, userId },
		{ $set: { forYou: false }, $unset: { userId: 1 } }
	);
	return matchedCount > 0 ? { ...row, forYou: false, userId: undefined } : null;
}
