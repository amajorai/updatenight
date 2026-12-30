import {
	type AlertType,
	EMAIL_ALERT_TYPES,
	type EmailAlertChoice,
} from "@updatenight/types/alerts";
import type { StoredTypes } from "./prefs.ts";
import type { PushSubscriptionInput } from "./push.ts";

/** The alert data of one member, as the routes and senders need it. */
export interface AlertSettingsView {
	linkedName: string | null;
	pushTypes: StoredTypes;
	telegramChatId: string | null;
	telegramTypes: StoredTypes;
}

// Loaded on first use, like the other community writes, so importing the
// alert code never opens the database settings.
const db = () => import("@updatenight/db");

/** A browser can hold one subscription; a member keeps at most this many. */
export const PUSH_DEVICES_MAX = 10;

const TELEGRAM_UNSET = {
	telegramChatId: "",
	telegramLinkedAt: "",
	telegramName: "",
};

interface SettingsDoc {
	pushTypes?: string[] | null;
	telegramChatId?: string | null;
	telegramName?: string | null;
	telegramTypes?: string[] | null;
}

export async function readSettings(userId: string): Promise<AlertSettingsView> {
	const { AlertSettings } = await db();
	const doc = (await AlertSettings.findOne({ userId })
		.select("telegramChatId telegramName telegramTypes pushTypes")
		.lean()) as SettingsDoc | null;
	return {
		linkedName: doc?.telegramChatId ? (doc.telegramName ?? null) : null,
		pushTypes: doc?.pushTypes,
		telegramChatId: doc?.telegramChatId ?? null,
		telegramTypes: doc?.telegramTypes,
	};
}

export async function countPushDevices(userId: string): Promise<number> {
	const { PushSubscription } = await db();
	return await PushSubscription.countDocuments({ userId });
}

/** Keeps the hash of a new start code; an older code stops working. */
export async function saveLinkCode(
	userId: string,
	hash: string,
	expiresAt: Date
): Promise<void> {
	const { AlertSettings } = await db();
	await AlertSettings.updateOne(
		{ userId },
		{
			$set: { linkCodeExpiresAt: expiresAt, linkCodeHash: hash },
			$setOnInsert: { userId },
		},
		{ upsert: true }
	);
}

/**
 * Ties a chat to the member whose start code this is, and uses the code up.
 * A chat linked to another member before moves to this one. Answers the
 * member's id, or null when the code is unknown or expired.
 */
export async function linkChat(input: {
	chatId: string;
	hash: string;
	name: string;
	now: Date;
}): Promise<string | null> {
	const { AlertSettings } = await db();
	const owner = (await AlertSettings.findOne({
		linkCodeExpiresAt: { $gt: input.now },
		linkCodeHash: input.hash,
	})
		.select("userId")
		.lean()) as { userId: string } | null;
	if (!owner) {
		return null;
	}
	await AlertSettings.updateMany(
		{ telegramChatId: input.chatId, userId: { $ne: owner.userId } },
		{ $unset: TELEGRAM_UNSET }
	);
	const linked = await AlertSettings.findOneAndUpdate(
		{ linkCodeHash: input.hash, userId: owner.userId },
		{
			$set: {
				telegramChatId: input.chatId,
				telegramLinkedAt: input.now,
				telegramName: input.name,
			},
			$unset: { linkCodeExpiresAt: "", linkCodeHash: "" },
		}
	)
		.select("userId")
		.lean();
	return linked ? owner.userId : null;
}

export async function unlinkUser(userId: string): Promise<void> {
	const { AlertSettings } = await db();
	await AlertSettings.updateOne(
		{ userId },
		{
			$unset: { ...TELEGRAM_UNSET, linkCodeExpiresAt: "", linkCodeHash: "" },
		}
	);
}

/** Drops a chat's link, after /stop or when Telegram says it is blocked. */
export async function unlinkChat(chatId: string): Promise<boolean> {
	const { AlertSettings } = await db();
	const result = await AlertSettings.updateOne(
		{ telegramChatId: chatId },
		{ $unset: TELEGRAM_UNSET }
	);
	return result.modifiedCount > 0;
}

export async function saveTypes(
	userId: string,
	channel: "push" | "telegram",
	types: AlertType[]
): Promise<void> {
	const { AlertSettings } = await db();
	const field = channel === "push" ? "pushTypes" : "telegramTypes";
	await AlertSettings.updateOne(
		{ userId },
		{ $set: { [field]: types }, $setOnInsert: { userId } },
		{ upsert: true }
	);
}

/** The kinds of alert mail this member turned off; none when never changed. */
export async function readEmailOff(userId: string): Promise<string[]> {
	const { AlertSettings } = await db();
	const doc = (await AlertSettings.findOne({ userId })
		.select("emailOff")
		.lean()) as { emailOff?: string[] | null } | null;
	return doc?.emailOff ?? [];
}

/**
 * Turns kinds of alert mail on or off. Each half is one atomic update that is
 * safe to run twice, so a link in a mail and the settings page can both
 * write at the same moment.
 */
export async function saveEmailChoice(
	userId: string,
	patch: Partial<EmailAlertChoice>
): Promise<void> {
	const { AlertSettings } = await db();
	const off = EMAIL_ALERT_TYPES.filter((type) => patch[type] === false);
	const on = EMAIL_ALERT_TYPES.filter((type) => patch[type] === true);
	if (off.length > 0) {
		await AlertSettings.updateOne(
			{ userId },
			{
				$addToSet: { emailOff: { $each: off } },
				$setOnInsert: { userId },
			},
			{ upsert: true }
		);
	}
	if (on.length > 0) {
		await AlertSettings.updateOne(
			{ userId },
			{ $pull: { emailOff: { $in: on } } }
		);
	}
}

/** A banned member can not sign in to turn alerts off, so none are sent. */
export async function isBanned(userId: string): Promise<boolean> {
	const { User } = await db();
	const user = await User.findById(userId)
		.select("banned")
		.lean<{ banned?: boolean | null } | null>();
	return user?.banned === true;
}

/** The address alert mails of one member go to. */
export interface AlertAccount {
	banned: boolean;
	email: string;
	verified: boolean;
}

/** Null when there is no such member, or none with an address. */
export async function readAlertAccount(
	userId: string
): Promise<AlertAccount | null> {
	const { User } = await db();
	const user = await User.findById(userId)
		.select("email emailVerified banned")
		.lean<{
			banned?: boolean | null;
			email?: string | null;
			emailVerified?: boolean | null;
		} | null>();
	if (!user?.email) {
		return null;
	}
	return {
		banned: user.banned === true,
		email: user.email,
		verified: user.emailVerified === true,
	};
}

/**
 * Keeps a browser's subscription for this member. The same endpoint signed
 * in as someone else moves to this member. Past the limit, the oldest goes.
 */
export async function savePushSubscription(
	userId: string,
	subscription: PushSubscriptionInput
): Promise<void> {
	const { PushSubscription } = await db();
	await PushSubscription.updateOne(
		{ endpoint: subscription.endpoint },
		{
			$set: {
				auth: subscription.auth,
				p256dh: subscription.p256dh,
				userId,
			},
		},
		{ upsert: true }
	);
	const extra = (await PushSubscription.find({ userId })
		.sort({ updatedAt: -1 })
		.skip(PUSH_DEVICES_MAX)
		.select("_id")
		.lean()) as { _id: unknown }[];
	if (extra.length > 0) {
		await PushSubscription.deleteMany({
			_id: { $in: extra.map((doc) => doc._id) },
		});
	}
}

export async function deletePushSubscription(
	userId: string,
	endpoint: string
): Promise<void> {
	const { PushSubscription } = await db();
	await PushSubscription.deleteOne({ endpoint, userId });
}

export async function deletePushEndpoint(endpoint: string): Promise<void> {
	const { PushSubscription } = await db();
	await PushSubscription.deleteOne({ endpoint });
}

export async function pushSubscriptionsOf(
	userId: string
): Promise<PushSubscriptionInput[]> {
	const { PushSubscription } = await db();
	const docs = await PushSubscription.find({ userId })
		.select("endpoint p256dh auth")
		.lean<PushSubscriptionInput[]>();
	return docs.map(({ auth, endpoint, p256dh }) => ({ auth, endpoint, p256dh }));
}

/** Everyone with a linked chat, a subscribed browser or a phone. */
export async function membersWithAlerts(): Promise<string[]> {
	const { AlertSettings, PhoneDevice, PushSubscription } = await db();
	const [linked, subscribed, phones] = await Promise.all([
		AlertSettings.distinct("userId", {
			telegramChatId: { $type: "string" },
		}),
		PushSubscription.distinct("userId"),
		PhoneDevice.distinct("userId"),
	]);
	return [...new Set([...linked, ...subscribed, ...phones].map(String))];
}
