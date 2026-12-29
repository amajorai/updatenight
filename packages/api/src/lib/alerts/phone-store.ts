import type { AlertType } from "@updatenight/types/alerts";
import { type PhoneDeviceInput, RECEIPTS_MAX } from "./phone.ts";
import type { StoredTypes } from "./prefs.ts";

// Loaded on first use, like the other alert data (store.ts).
const db = () => import("@updatenight/db");

/** A member keeps at most this many phones, the same as browsers. */
export const PHONE_DEVICES_MAX = 10;

/** The kinds this member's phones get; unset means every kind. */
export async function readPhoneTypes(userId: string): Promise<StoredTypes> {
	const { AlertSettings } = await db();
	const doc = (await AlertSettings.findOne({ userId })
		.select("phoneTypes")
		.lean()) as { phoneTypes?: string[] | null } | null;
	return doc?.phoneTypes;
}

export async function savePhoneTypes(
	userId: string,
	types: AlertType[]
): Promise<void> {
	const { AlertSettings } = await db();
	await AlertSettings.updateOne(
		{ userId },
		{ $set: { phoneTypes: types }, $setOnInsert: { userId } },
		{ upsert: true }
	);
}

export async function countPhones(userId: string): Promise<number> {
	const { PhoneDevice } = await db();
	return await PhoneDevice.countDocuments({ userId });
}

/**
 * Keeps a phone for this member. A phone another member used before moves to
 * this member. Past the limit, the one not seen for longest goes.
 */
export async function savePhone(
	userId: string,
	device: PhoneDeviceInput
): Promise<void> {
	const { PhoneDevice } = await db();
	await PhoneDevice.updateOne(
		{ token: device.token },
		{
			$set: { platform: device.platform, userId },
			$unset: { ticketAt: "", ticketId: "" },
		},
		{ upsert: true }
	);
	const extra = (await PhoneDevice.find({ userId })
		.sort({ updatedAt: -1 })
		.skip(PHONE_DEVICES_MAX)
		.select("_id")
		.lean()) as { _id: unknown }[];
	if (extra.length > 0) {
		await PhoneDevice.deleteMany({
			_id: { $in: extra.map((doc) => doc._id) },
		});
	}
}

/**
 * Drops a phone, whoever it belonged to: only the phone itself knows its
 * token, and after a change of account it must be able to end the old alerts.
 */
export async function deletePhone(token: string): Promise<void> {
	const { PhoneDevice } = await db();
	await PhoneDevice.deleteOne({ token });
}

export async function phoneTokensOf(userId: string): Promise<string[]> {
	const { PhoneDevice } = await db();
	const docs = await PhoneDevice.find({ userId })
		.select("token")
		.lean<{ token: string }[]>();
	return docs.map((doc) => doc.token);
}

/** One send whose receipt is still to be read. */
export interface PhoneTicket {
	at: Date;
	id: string;
	token: string;
}

/**
 * Remembers a send so its receipt can be read later. A phone with a ticket
 * waiting keeps that one, so many alerts in a row do not put the check off.
 */
export async function keepPhoneTicket(ticket: PhoneTicket): Promise<void> {
	const { PhoneDevice } = await db();
	await PhoneDevice.updateOne(
		{ ticketId: null, token: ticket.token },
		{ $set: { ticketAt: ticket.at, ticketId: ticket.id } },
		{ timestamps: false }
	);
}

/** The oldest sends from before `before` with an unread receipt. */
export async function phoneTicketsBefore(before: Date): Promise<PhoneTicket[]> {
	const { PhoneDevice } = await db();
	const docs = await PhoneDevice.find({ ticketAt: { $lte: before } })
		.sort({ ticketAt: 1 })
		.limit(RECEIPTS_MAX)
		.select("token ticketId ticketAt")
		.lean<{ ticketAt: Date; ticketId: string; token: string }[]>();
	return docs.map((doc) => ({
		at: doc.ticketAt,
		id: doc.ticketId,
		token: doc.token,
	}));
}

/** The receipt was read, or is too old to ask for. */
export async function clearPhoneTickets(ids: readonly string[]): Promise<void> {
	const { PhoneDevice } = await db();
	await PhoneDevice.updateMany(
		{ ticketId: { $in: [...ids] } },
		{ $unset: { ticketAt: "", ticketId: "" } },
		{ timestamps: false }
	);
}

/** Drops phones by their dead sends; one that registered again since stays. */
export async function deletePhonesByTicket(
	ids: readonly string[]
): Promise<void> {
	const { PhoneDevice } = await db();
	await PhoneDevice.deleteMany({ ticketId: { $in: [...ids] } });
}
