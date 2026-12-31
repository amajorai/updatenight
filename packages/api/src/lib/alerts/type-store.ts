import { isDuplicateKeyError } from "@updatenight/db/duplicate-key";
import { ALERT_TYPES, type AlertTypeChoice } from "@updatenight/types/alerts";

// Loaded on first use, like the other alert data (store.ts).
const db = () => import("@updatenight/db");

/** The fields that hold the kinds a channel gets; unset means every kind. */
export type TypesField = "phoneTypes" | "pushTypes" | "telegramTypes";

/**
 * Turns kinds of one channel on or off. Every step changes only the kinds it
 * is about, inside the database, so two devices that save at the same moment
 * both keep their change. Each step is safe to run twice.
 */
export async function saveTypeChoice(
	userId: string,
	field: TypesField,
	patch: Partial<AlertTypeChoice>
): Promise<void> {
	const { AlertSettings } = await db();
	const off = ALERT_TYPES.filter((type) => patch[type] === false);
	const on = ALERT_TYPES.filter((type) => patch[type] === true);
	if (off.length > 0) {
		try {
			await AlertSettings.updateOne(
				{ userId },
				{ $setOnInsert: { userId } },
				{ upsert: true }
			);
		} catch (error) {
			// Two first saves raced on the upsert; the record exists now.
			if (!isDuplicateKeyError(error)) {
				throw error;
			}
		}
		// A channel that was never changed gets the full list to take from.
		await AlertSettings.updateOne(
			{ [field]: null, userId },
			{ $set: { [field]: [...ALERT_TYPES] } }
		);
		await AlertSettings.updateOne(
			{ userId },
			{ $pull: { [field]: { $in: off } } }
		);
	}
	if (on.length > 0) {
		// Without a list every kind is on already.
		await AlertSettings.updateOne(
			{ [field]: { $ne: null }, userId },
			{ $addToSet: { [field]: { $each: on } } }
		);
	}
}
