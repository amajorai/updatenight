import {
	type SubscriptionAccess,
	tierOfSubscription,
} from "@updatenight/config/subscription";
import { APIError } from "better-auth/api";

// A publisher is an organization that is not the personal one every account
// gets at sign-up. Every signed-in account may create publishers, up to the
// limit of its plan. Admins and editors have no limit.

type Tier = ReturnType<typeof tierOfSubscription>;

/** Publishers an account may own, per plan. */
export const PUBLISHER_LIMITS: Readonly<Record<Tier, number>> = {
	free: 1,
	pro: 5,
	lifetime: 5,
	studio: 10,
	team: 20,
};

const PLAN_NAMES: Readonly<Record<Tier, string>> = {
	free: "Free",
	pro: "Pro",
	lifetime: "Lifetime",
	studio: "Studio",
	team: "Team",
};

/** The error code of the refusal, for the create dialog. */
export const PUBLISHER_LIMIT_CODE = "PUBLISHER_LIMIT_REACHED";

const STAFF_ROLES = new Set(["admin", "editor"]);

export interface PublisherOwner {
	banned?: unknown;
	id: string;
	personalOrgId?: unknown;
	role?: unknown;
}

function isStaff(user: PublisherOwner): boolean {
	return typeof user.role === "string" && STAFF_ROLES.has(user.role);
}

const publishers = (count: number) =>
	`${count} publisher${count === 1 ? "" : "s"}`;

/** What a user who reached the limit of the plan reads, in plain words. */
export function publisherLimitMessage(tier: Tier): string {
	const max = PUBLISHER_LIMITS[tier];
	const reached = `Your ${PLAN_NAMES[tier]} plan includes ${publishers(max)}, and you already have ${max === 1 ? "it" : "them"}.`;
	if (max < PUBLISHER_LIMITS.pro) {
		return `${reached} Upgrade to Pro to run up to ${publishers(PUBLISHER_LIMITS.pro)}.`;
	}
	return `${reached} Delete one you no longer use to make room for a new one.`;
}

/** The one rule better-auth asks before any organization is created. */
export function mayCreatePublisher(user: PublisherOwner): boolean {
	return user.banned !== true;
}

export interface PublisherLimitDeps {
	countOwnedPublishers: (user: PublisherOwner) => Promise<number>;
	findSubscription: (userId: string) => Promise<SubscriptionAccess | null>;
}

/** What somebody else reads who wants to make this account an owner. */
export const OWNER_LIMIT_MESSAGE =
	"This person already has as many publishers as their plan includes. They can upgrade or delete one first.";

/**
 * Throws a 403 with a plain-English message when the account already owns as
 * many publishers as its plan allows.
 */
export async function assertPublisherLimit(
	user: PublisherOwner,
	deps: PublisherLimitDeps,
	message: (tier: Tier) => string = publisherLimitMessage
): Promise<void> {
	if (isStaff(user)) {
		return;
	}
	const tier = tierOfSubscription(await deps.findSubscription(user.id));
	const owned = await deps.countOwnedPublishers(user);
	if (owned >= PUBLISHER_LIMITS[tier]) {
		throw new APIError("FORBIDDEN", {
			code: PUBLISHER_LIMIT_CODE,
			message: message(tier),
		});
	}
}

/** Whether a stored role, which may be a list such as "admin,owner", owns. */
export function isOwnerRole(role: unknown): boolean {
	return (
		typeof role === "string" &&
		role.split(",").some((one) => one.trim() === "owner")
	);
}

type Doc = Record<string, unknown>;
export interface PublisherDatabase {
	collection: (name: string) => {
		find: (filter: Doc, options?: Doc) => { toArray: () => Promise<Doc[]> };
	};
}

/**
 * The organizations the account owns, without its personal one. Ids are
 * compared as text: the personal organization and its membership are written
 * by the sign-up hook with text ids, the ones better-auth creates may hold
 * ObjectIds.
 */
export async function countOwnedPublishers(
	db: PublisherDatabase,
	user: PublisherOwner
): Promise<number> {
	const memberships = await db
		.collection("member")
		.find(
			{
				$expr: { $eq: [{ $toString: "$userId" }, String(user.id)] },
				role: { $regex: "(^|,)\\s*owner\\s*(,|$)" },
			},
			{ projection: { organizationId: 1 } }
		)
		.toArray();
	const owned = memberships.map((m) => String(m.organizationId));
	if (owned.length === 0) {
		return 0;
	}
	const personal = await db
		.collection("organization")
		.find(
			{
				isPersonal: true,
				$or: [
					{ id: { $in: owned } },
					{ $expr: { $in: [{ $toString: "$_id" }, owned] } },
				],
			},
			{ projection: { _id: 1, id: 1 } }
		)
		.toArray();
	const personalIds = new Set<string>(
		personal.flatMap((o) => [String(o._id), String(o.id)])
	);
	if (typeof user.personalOrgId === "string" && user.personalOrgId) {
		personalIds.add(user.personalOrgId);
	}
	return owned.filter((id) => !personalIds.has(id)).length;
}
