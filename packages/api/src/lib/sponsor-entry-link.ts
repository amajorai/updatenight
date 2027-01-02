import { SPONSORSHIP_TIERS, type SponsorshipSlot } from "@updatenight/config";

/** A sponsor's place, as far as the entry it shows depends on it. */
export interface SponsoredPlace {
	entryId?: unknown;
	kind?: string;
	slot: SponsorshipSlot;
}

/**
 * Checks the entry a place is to show. Only a published entry can be
 * sponsored, and a placement that is sold for one kind takes an entry of
 * that kind.
 */
export async function entryLink(
	place: SponsoredPlace,
	entryId: string
): Promise<
	{ error: string; status: 400 | 404 } | { update: Record<string, unknown> }
> {
	const { Entry } = await import("@updatenight/db");
	const entry = (await Entry.findOne({ _id: entryId, status: "published" })
		.select("kind")
		.lean()) as { kind?: string } | null;
	if (!entry) {
		return { error: "Entry not found", status: 404 };
	}
	if (!SPONSORSHIP_TIERS[place.slot]?.perKind) {
		return { update: { entryId } };
	}
	if (place.kind && entry.kind !== place.kind) {
		return {
			error: `This placement is for a ${place.kind} entry.`,
			status: 400,
		};
	}
	return { update: { entryId, kind: entry.kind } };
}

/**
 * Marks the entry a place shows now as sponsored, and clears the one it
 * showed before. The entry is usually chosen after the payment arrived, so
 * the payment alone does not set these fields.
 */
export async function syncLinkedEntries(
	previousId: unknown,
	entryId: string
): Promise<void> {
	const { syncSponsoredEntry } = await import(
		"@updatenight/payments/sponsored-entries"
	);
	const previous = previousId ? String(previousId) : null;
	if (previous && previous !== entryId) {
		await syncSponsoredEntry(previous);
	}
	await syncSponsoredEntry(entryId);
}
