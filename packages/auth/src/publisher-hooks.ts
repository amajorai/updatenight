import type { SubscriptionAccess } from "@updatenight/config/subscription";
import { client, Subscription } from "@updatenight/db";
import {
	assertPublisherLimit,
	countOwnedPublishers,
	type PublisherDatabase,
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

/** What happens around the creation and the removal of an organization. */
export const publisherHooks = {
	beforeCreateOrganization: async ({ user }: { user: PublisherOwner }) => {
		await assertPublisherLimit(user, {
			// The plan as it is right now: an ended, canceled or unknown plan
			// is free.
			findSubscription: async (userId) =>
				(await Subscription.findOne({
					userId,
				}).lean()) as SubscriptionAccess | null,
			countOwnedPublishers: (owner) =>
				countOwnedPublishers(
					client.db() as unknown as PublisherDatabase,
					owner
				),
		});
	},
	// After the removal, so a removal that fails takes no page from its team.
	afterDeleteOrganization: async ({
		organization,
	}: {
		organization: { id: string };
	}) => {
		try {
			await freePublishersOf(client.db(), String(organization.id));
		} catch (error) {
			// The team is gone already. Its pages can still be claimed: the API
			// treats a page of a deleted team as free (lib/publisher-teams.ts).
			console.error(
				`[auth] publishers of a deleted team not freed: ${error instanceof Error ? error.name : "error"}`
			);
		}
	},
};
