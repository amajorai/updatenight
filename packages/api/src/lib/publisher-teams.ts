import { teamsById } from "./stored-ids.ts";

/**
 * Which team runs a publisher page. Deleting a team frees its publishers
 * (packages/auth/src/publisher-hooks.ts), but a page can still name a team
 * that was deleted before that rule or while the clean-up failed. Such a page
 * counts as free.
 */

async function teamExists(orgId: string): Promise<boolean> {
	const { client } = await import("@updatenight/db");
	const team = await client
		.db()
		.collection("organization")
		.findOne(teamsById([orgId]), { projection: { _id: 1 } });
	return Boolean(team);
}

/** Whether a team that still exists runs the publisher. */
export async function isClaimed(brand: {
	orgId?: string | null;
}): Promise<boolean> {
	return Boolean(brand.orgId) && (await teamExists(String(brand.orgId)));
}

/**
 * Gives a free publisher to the team and verifies it. Every write names the
 * owner it takes over from, none or the deleted team, so of two claims only
 * one gets the page. Returns false when the page is gone or claimed.
 */
export async function givePublisher(
	brandId: unknown,
	orgId: string
): Promise<boolean> {
	const { Brand } = await import("@updatenight/db");
	const giveFrom = async (owner: string | null) =>
		Boolean(
			await Brand.findOneAndUpdate(
				{ _id: brandId, orgId: owner },
				{
					$set: { orgId, verified: true },
					// The domain was the proof of the deleted team.
					...(owner && { $unset: { verifiedBy: 1, verifiedDomain: 1 } }),
				},
				{ new: true }
			)
		);
	if (await giveFrom(null)) {
		return true;
	}
	const brand = await Brand.findById(brandId)
		.select("orgId")
		.lean<{ orgId?: string | null } | null>();
	if (!brand?.orgId || (await isClaimed(brand))) {
		return false;
	}
	return giveFrom(brand.orgId);
}
