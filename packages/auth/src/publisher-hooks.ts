import type { SubscriptionAccess } from "@updatenight/config/subscription";
import { client, Subscription } from "@updatenight/db";
import { removeTeam } from "@updatenight/db/account-removal-teams";
import {
	assertPublisherLimit,
	countOwnedPublishers,
	isOwnerRole,
	OWNER_LIMIT_MESSAGE,
	type PublisherDatabase,
	type PublisherLimitDeps,
	type PublisherOwner,
} from "./publisher-limit";

type Database = ReturnType<typeof client.db>;

/**
 * Frees the publisher pages of a team that was deleted, so another team can
 * claim them, and closes the claims it still had open. The badge goes too:
 * it stood for the team that ran the page.
 */
export async function freePublishersOf(
	db: Database,
	orgId: string
): Promise<void> {
	const updatedAt = new Date();
	await db.collection("brands").updateMany(
		{ orgId },
		{
			$set: { updatedAt, verified: false },
			$unset: { orgId: 1, verifiedBy: 1, verifiedDomain: 1 },
		}
	);
	await db
		.collection("brandclaims")
		.updateMany(
			{ orgId, status: "pending" },
			{ $set: { status: "rejected", updatedAt } }
		);
}

/**
 * One step after a removal that is already done: a failure is written down
 * and does not reach the person, for whom the team is gone.
 */
async function afterwards(
	what: string,
	step: () => Promise<void>
): Promise<void> {
	try {
		await step();
	} catch (error) {
		console.error(
			`[auth] ${what}: ${error instanceof Error ? error.name : "error"}`
		);
	}
}

const limitDeps: PublisherLimitDeps = {
	// The plan as it is right now: an ended, canceled or unknown plan is free.
	findSubscription: async (userId) =>
		(await Subscription.findOne({
			userId,
		}).lean()) as SubscriptionAccess | null,
	countOwnedPublishers: (owner) =>
		countOwnedPublishers(client.db() as unknown as PublisherDatabase, owner),
};

/** What happens around an organization: who may own it, and its removal. */
export const publisherHooks = {
	beforeCreateOrganization: async ({ user }: { user: PublisherOwner }) => {
		await assertPublisherLimit(user, limitDeps);
	},
	// Somebody who becomes an owner needs room for it, as when creating one.
	beforeUpdateMemberRole: async ({
		member,
		newRole,
		user,
	}: {
		member: { role: string };
		newRole: string;
		user: PublisherOwner;
	}) => {
		if (isOwnerRole(newRole) && !isOwnerRole(member.role)) {
			await assertPublisherLimit(user, limitDeps, () => OWNER_LIMIT_MESSAGE);
		}
	},
	beforeAcceptInvitation: async ({
		invitation,
		user,
	}: {
		invitation: { role?: string | null };
		user: PublisherOwner;
	}) => {
		if (isOwnerRole(invitation.role)) {
			await assertPublisherLimit(user, limitDeps);
		}
	},
	// After the removal, so a removal that fails takes no page from its team.
	afterDeleteOrganization: async ({
		organization,
	}: {
		organization: { id: string };
	}) => {
		const teamId = String(organization.id);
		// When this fails its pages can still be claimed: the API treats a page
		// of a deleted team as free (lib/publisher-teams.ts).
		await afterwards("publishers of a deleted team not freed", () =>
			freePublishersOf(client.db(), teamId)
		);
		// better-auth deletes the team, its members and its invitations only.
		await afterwards("rows of a deleted team not removed", () =>
			removeTeam(client.db(), teamId)
		);
	},
};
