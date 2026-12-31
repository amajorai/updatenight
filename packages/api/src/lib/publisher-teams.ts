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

/** What a publisher has from its team, the badge aside. */
const TEAM_FIELDS: ReadonlySet<string> = new Set([
	"orgId",
	"verifiedBy",
	"verifiedDomain",
]);

type PublisherRow = Record<string, unknown> & { _id: unknown };

/**
 * The publisher as its page shows it. One that still names a deleted team is
 * free: it has no team and no badge, as when the team is deleted today.
 */
export async function withoutDeletedTeam(
	brand: PublisherRow
): Promise<PublisherRow> {
	if (!brand.orgId || (await isClaimed({ orgId: String(brand.orgId) }))) {
		return brand;
	}
	const own = Object.entries(brand).filter(
		([field]) => !TEAM_FIELDS.has(field)
	);
	return { ...Object.fromEntries(own), _id: brand._id, verified: false };
}

/**
 * Gives a free publisher to the team and verifies it. Every write names the
 * owner it takes over from, none or the deleted team, so of two claims only
 * one gets the page. A page the team has already is verified and counts as
 * given, so an approval that broke off after this step can be finished.
 * Returns false when the page is gone or another team runs it.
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
	if (brand?.orgId && String(brand.orgId) === orgId) {
		return Boolean(
			await Brand.findOneAndUpdate(
				{ _id: brandId, orgId: brand.orgId },
				{ $set: { verified: true } },
				{ new: true }
			)
		);
	}
	if (!brand?.orgId || (await isClaimed(brand))) {
		return false;
	}
	return giveFrom(brand.orgId);
}
