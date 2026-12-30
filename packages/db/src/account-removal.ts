import type { Db, Document } from "mongodb";
import mongoose from "mongoose";
import {
	ACCOUNT_DATA,
	type AccountDataRule,
	AUTH_DATA,
	type RowRule,
} from "./account-removal-table.ts";
import { isObjectId } from "./object-id.ts";

/** The part of a database the removal of an account uses. */
export type RemovalDatabase = Pick<Db, "collection">;

/**
 * The id of an account that is being deleted, or an error. Every filter of
 * the removal is made from this: the driver leaves out a field without a
 * value, and such a filter would name everybody's rows.
 */
export function accountId(value: unknown): string {
	if (typeof value !== "string" || value.trim() === "") {
		throw new Error("An account can only be removed by its id");
	}
	return value;
}

/** The id as text or as an ObjectId: collections store it either way. */
export function heldAs(id: string): Document | string {
	return isObjectId(id)
		? { $in: [id, new mongoose.Types.ObjectId(id)] }
		: accountId(id);
}

/** The filter of a rule. The id always comes last, so nothing replaces it. */
export function rowsOf(rule: RowRule, userId: string): Document {
	const id = accountId(userId);
	return {
		...rule.where,
		[rule.field]: rule.prefix ? `${rule.prefix}${id}` : heldAs(id),
	};
}

/** Takes the id out of rows that stay. */
async function clearRows(
	db: RemovalDatabase,
	rule: AccountDataRule,
	userId: string
): Promise<void> {
	const rows = db.collection(rule.collection);
	for (const field of rule.takeOut ?? []) {
		const update: Document = { $pull: { [field]: heldAs(userId) } };
		await rows.updateMany(rowsOf({ field }, userId), update);
	}
	for (const { by, set, unset } of rule.change ?? []) {
		const update: Document = {
			...(set && { $set: set }),
			...(unset && {
				$unset: Object.fromEntries(unset.map((field) => [field, 1])),
			}),
		};
		await rows.updateMany(rowsOf(by, userId), update);
	}
}

/**
 * Carries out the table for one account: rows that stay lose the person, then
 * the person's own rows go. Stops at the first failure. Doing it again does
 * no harm and finishes the rest.
 */
export async function removeAccountRows(
	db: RemovalDatabase,
	userId: string
): Promise<void> {
	const id = accountId(userId);
	const rules = [...Object.values(ACCOUNT_DATA), ...AUTH_DATA];
	for (const rule of rules) {
		await clearRows(db, rule, id);
	}
	for (const rule of rules) {
		for (const rows of rule.remove ?? []) {
			await db.collection(rule.collection).deleteMany(rowsOf(rows, id));
		}
	}
}
