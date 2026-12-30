import { SPONSORSHIP_TIERS, type SponsorshipSlot } from "@updatenight/config";

export function isSponsorshipSlot(value: unknown): value is SponsorshipSlot {
	return typeof value === "string" && Object.hasOwn(SPONSORSHIP_TIERS, value);
}

export interface StoredSponsorship {
	_id: unknown;
	endsAt?: Date | null;
	entryId?: unknown;
	polarOrderId?: string;
	polarSubscriptionId?: string;
	slot: string;
	startsAt?: Date | null;
	status?: string;
	stoppedByAdmin?: boolean;
}

function latestEnd(rows: { endsAt?: Date | null }[]): Date | null {
	let latest: Date | null = null;
	for (const row of rows) {
		if (row.endsAt && (!latest || row.endsAt > latest)) {
			latest = row.endsAt;
		}
	}
	return latest;
}

/**
 * Brings the sponsor fields of an entry in line with the sponsorships that
 * run for it right now (status active and not past their end):
 * `sponsored`, `sponsoredUntil` (the latest end of any placement) and
 * `categorySponsorUntil` (the latest end of a category placement, which the
 * public list reads). With no running sponsorship all three are cleared.
 * Every change of a sponsorship goes through here, so the entry never keeps
 * a flag that nothing backs.
 */
export async function syncSponsoredEntry(
	entryId: unknown,
	now: Date = new Date()
): Promise<void> {
	if (!entryId) {
		return;
	}
	const { Sponsorship, Entry } = await import("@updatenight/db");
	const running = await Sponsorship.find(
		{ entryId, status: "active", endsAt: { $gt: now } },
		{ slot: 1, endsAt: 1 }
	).lean<{ endsAt?: Date | null; slot: string }[]>();
	const until = {
		sponsoredUntil: latestEnd(running),
		categorySponsorUntil: latestEnd(
			running.filter(
				(row) =>
					isSponsorshipSlot(row.slot) && SPONSORSHIP_TIERS[row.slot].perKind
			)
		),
	};
	const set: Record<string, unknown> = { sponsored: running.length > 0 };
	const unset: Record<string, ""> = {};
	for (const [field, end] of Object.entries(until)) {
		if (end) {
			set[field] = end;
		} else {
			unset[field] = "";
		}
	}
	await Entry.updateOne(
		{ _id: entryId },
		Object.keys(unset).length > 0 ? { $set: set, $unset: unset } : { $set: set }
	);
}

/**
 * Ends every sponsorship whose paid time is over and clears the sponsor
 * fields of its entry. Safe to run at any time and any number of times.
 */
export async function expireSponsorships(
	now: Date = new Date()
): Promise<number> {
	const { Sponsorship } = await import("@updatenight/db");
	const over = { status: "active", endsAt: { $lte: now } };
	const ended = await Sponsorship.find(over, { entryId: 1 }).lean<
		{ _id: unknown; entryId?: unknown }[]
	>();
	for (const row of ended) {
		// A renewal that arrived in between has moved the end; it stays active.
		await Sponsorship.updateOne(
			{ ...over, _id: row._id },
			{ $set: { status: "expired" } }
		);
		await syncSponsoredEntry(row.entryId, now);
	}
	return ended.length;
}
