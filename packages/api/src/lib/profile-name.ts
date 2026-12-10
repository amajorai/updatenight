import { z } from "zod";

/**
 * The display name of an account, shared by `PATCH /profile` and the chat
 * agent. Only the name field is ever read or written here; nothing touches
 * the email, the password, the linked sign-ins or the sessions.
 */
export const displayNameSchema = z.string().min(1).max(100);

/** The current display name of the user, or null when there is no account. */
export async function currentDisplayName(
	userId: string
): Promise<string | null> {
	const { User } = await import("@updatenight/db");
	const user = await User.findById(userId)
		.select("name")
		.lean<{ name?: string } | null>();
	return typeof user?.name === "string" ? user.name : null;
}

/**
 * Sets the display name, but only while it still reads `expected`, so a
 * change or an undo never overwrites a rename made since. Returns false when
 * the name has changed or the account is gone. A new name is checked with
 * displayNameSchema by the caller; an undo puts back the stored name as it
 * was, whatever its length.
 */
export async function replaceDisplayName(
	userId: string,
	expected: string,
	next: string
): Promise<boolean> {
	if (!next) {
		throw new Error("A display name cannot be empty");
	}
	const { User } = await import("@updatenight/db");
	const result = await User.updateOne(
		{ _id: userId, name: expected },
		{ $set: { name: next, updatedAt: new Date() } }
	);
	return result.matchedCount === 1;
}
