import type { DirectConversationRecord } from "@updatenight/db";
import type {
	MessageAudience,
	MessagePerson,
	MessageSendState,
} from "@updatenight/types";
import { connectedDb } from "../connected-db.ts";
import { isOwnRequest, otherMember } from "./rules.ts";

interface AccountRow {
	_id: unknown;
	banned?: boolean | null;
	emailVerified?: boolean;
	image?: string | null;
	name: string;
}

interface ProfileRow {
	displayName: string;
	handle: string;
	isPublic?: boolean;
	userId: string;
}

/** Whether an account may send, or why not. */
export type Standing = "closed" | "unverified" | "yes";

async function loadAccount(userId: string): Promise<AccountRow | null> {
	const { User } = await connectedDb();
	return (await User.findById(userId)
		.select("name image emailVerified banned")
		.lean()) as AccountRow | null;
}

// Read from the account at every send, not from the session: a session can
// be older than a ban.
function standingOf(account: AccountRow | null): Standing {
	if (!account || account.banned === true) {
		return "closed";
	}
	return account.emailVerified === true ? "yes" : "unverified";
}

const canReceive = (account: AccountRow | null) =>
	account !== null && account.banned !== true;

/** Names and pictures of people, by user id. */
export async function loadPeople(
	userIds: string[]
): Promise<Map<string, MessagePerson>> {
	const people = new Map<string, MessagePerson>();
	if (userIds.length === 0) {
		return people;
	}
	const { BuilderProfile, User } = await connectedDb();
	const [accounts, profiles] = (await Promise.all([
		User.find({ _id: { $in: userIds } })
			.select("name image")
			.lean(),
		BuilderProfile.find({ userId: { $in: userIds } })
			.select("userId handle displayName isPublic")
			.lean(),
	])) as unknown as [AccountRow[], ProfileRow[]];
	const byUser = new Map(profiles.map((profile) => [profile.userId, profile]));
	for (const account of accounts) {
		const id = String(account._id);
		const profile = byUser.get(id);
		people.set(id, {
			handle: profile?.isPublic ? profile.handle : null,
			image: account.image ?? null,
			name: profile?.displayName ?? account.name,
		});
	}
	return people;
}

const UNKNOWN_PERSON: MessagePerson = {
	handle: null,
	image: null,
	name: "Unknown",
};

export const personOf = (people: Map<string, MessagePerson>, userId: string) =>
	people.get(userId) ?? UNKNOWN_PERSON;

/** Whether one of the two blocked the other, and whether it was the viewer. */
export async function blocksBetween(userId: string, otherId: string) {
	const { UserBlock } = await connectedDb();
	const [byMe, byThem] = await Promise.all([
		UserBlock.exists({ blockedId: otherId, blockerId: userId }),
		UserBlock.exists({ blockedId: userId, blockerId: otherId }),
	]);
	return { any: Boolean(byMe || byThem), byMe: Boolean(byMe) };
}

/**
 * Whether the viewer can write in a conversation. A sent request says
 * "waiting" before anything else, so its sender never learns that they were
 * blocked, deleted or not read. "closed" gives no reason either.
 */
export async function sendStateIn(
	conversation: DirectConversationRecord,
	userId: string
): Promise<{ blocked: boolean; send: MessageSendState }> {
	const otherId = otherMember(conversation, userId);
	const [me, them, blocks] = await Promise.all([
		loadAccount(userId),
		loadAccount(otherId),
		blocksBetween(userId, otherId),
	]);
	const blocked = blocks.byMe;
	const standing = standingOf(me);
	if (standing !== "yes") {
		return { blocked, send: standing };
	}
	if (isOwnRequest(conversation, userId) && !blocked) {
		return { blocked, send: "waiting" };
	}
	return { blocked, send: blocks.any || !canReceive(them) ? "closed" : "yes" };
}

/**
 * How the viewer may start with somebody they have no conversation with:
 * the state the conversation begins in, or why not. Every reason of the
 * other person reads "closed".
 */
export async function openingWith(
	userId: string,
	otherId: string
): Promise<
	{ refused: "closed" | "unverified" } | { state: "open" | "request" }
> {
	const { Follow, MessageSettings } = await connectedDb();
	const [me, them, blocks, settings, follows] = await Promise.all([
		loadAccount(userId),
		loadAccount(otherId),
		blocksBetween(userId, otherId),
		MessageSettings.findOne({ userId: otherId }).select("allow").lean(),
		Follow.exists({
			followerId: otherId,
			targetId: userId,
			targetKind: "person",
		}),
	]);
	const standing = standingOf(me);
	if (standing !== "yes") {
		return { refused: standing };
	}
	const allow = ((settings as { allow?: MessageAudience } | null)?.allow ??
		"everyone") as MessageAudience;
	const shut = allow === "nobody" || (allow === "following" && !follows);
	if (blocks.any || shut || !canReceive(them)) {
		return { refused: "closed" };
	}
	return { state: follows ? "open" : "request" };
}
