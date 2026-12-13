/**
 * Saves a vetted target to the queue, or a rejected one with its reason
 * (the admin view lists both). One target per address: an address that is
 * queued, contacted or stopped is never added again; a rejected one may be
 * replaced by a fresh row that passes. A rejected address is kept only in
 * masked form, since it will not be emailed.
 */
import {
	emailDomain,
	hashEmail,
	maskEmail,
	normalizeEmail,
} from "./address.ts";
import type { NewTarget, OutreachStore } from "./store.ts";
import type { OutreachTarget, OutreachTargetData } from "./types.ts";

export type SaveOutcome =
	| { status: "queued"; target: OutreachTarget }
	| { reason: string; status: "rejected"; target: OutreachTarget | null };

/** True when an address is already in outreach and may not be re-added. */
export async function existingTargetReason(
	store: OutreachStore,
	email: string
): Promise<string | null> {
	const existing = await store.findTargetByHash(hashEmail(email));
	if (!existing || existing.status === "rejected") {
		return null;
	}
	return `address already in outreach (${existing.status})`;
}

export async function saveTarget(
	store: OutreachStore,
	input: {
		data: OutreachTargetData;
		origin: NewTarget["origin"];
		reason: string | null;
	}
): Promise<SaveOutcome> {
	const email = normalizeEmail(input.data.email);
	const emailHash = hashEmail(email);
	const emailMasked = maskEmail(email);
	const existing = await store.findTargetByHash(emailHash);
	if (existing && existing.status !== "rejected") {
		return {
			status: "rejected",
			reason: `address already in outreach (${existing.status})`,
			target: null,
		};
	}
	const row: NewTarget = {
		...input.data,
		email: input.reason ? emailMasked : email,
		domain: input.data.domain || emailDomain(email),
		emailHash,
		emailMasked,
		origin: input.origin,
		status: input.reason ? "rejected" : "queued",
		rejectReason: input.reason,
	};
	const target = existing
		? await store.replaceTarget(existing.id, row)
		: await store.insertTarget(row);
	if (input.reason) {
		return { status: "rejected", reason: input.reason, target };
	}
	return { status: "queued", target };
}
