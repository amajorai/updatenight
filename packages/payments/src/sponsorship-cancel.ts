/**
 * An admin ends sponsorships by hand. The subscription is ended at Polar
 * first: a place that is only marked canceled here would still be billed
 * every month, and the next payment would bring it back.
 */
import { isDealSlot } from "@updatenight/config";
import { endDealSlot } from "./deal-slot-refunds.ts";
import type { StoredDealSlot } from "./deal-slots.ts";
import {
	type StoredSponsorship,
	syncSponsoredEntry,
} from "./sponsored-entries.ts";

// What Polar answers when there is nothing left to end.
const NOTHING_TO_END = new Set([
	"AlreadyCanceledSubscription",
	"ResourceNotFound",
]);

async function endAtPolar(subscriptionId: string): Promise<void> {
	// Loaded only here: most rows have no subscription to end.
	const { getClient } = await import("./polar-client.ts");
	try {
		await getClient().subscriptions.revoke({ id: subscriptionId });
	} catch (error) {
		if (!(error instanceof Error && NOTHING_TO_END.has(error.name))) {
			throw error;
		}
	}
}

/**
 * Cancels the sponsorships and gives the number that is still running
 * because Polar did not end its subscription. Those keep their status, so
 * the admin sees them and can press Cancel again.
 */
export async function cancelSponsorships(ids: string[]): Promise<number> {
	const { Sponsorship } = await import("@updatenight/db");
	const rows = await Sponsorship.find({ _id: { $in: ids } }).lean<
		(StoredDealSlot & StoredSponsorship)[]
	>();
	const ended: unknown[] = [];
	const entryIds = new Set<string>();
	for (const row of rows) {
		try {
			if (row.polarSubscriptionId) {
				await endAtPolar(row.polarSubscriptionId);
			}
		} catch (error) {
			const name = error instanceof Error ? error.name : typeof error;
			console.error(`[payments] sponsorship not ended at Polar: ${name}`);
			continue;
		}
		ended.push(row._id);
		if (row.entryId) {
			entryIds.add(String(row.entryId));
		}
	}
	await Sponsorship.updateMany(
		{ _id: { $in: ended } },
		{ $set: { status: "canceled", stoppedByAdmin: true } }
	);
	for (const row of rows) {
		if (isDealSlot(row.slot) && ended.includes(row._id)) {
			await endDealSlot(row);
		}
	}
	for (const entryId of entryIds) {
		await syncSponsoredEntry(entryId);
	}
	return rows.length - ended.length;
}
