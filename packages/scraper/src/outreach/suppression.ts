/**
 * The global suppression list. An opt-out, a "no thanks", an angry or
 * legal reply, a hard bounce or a complaint suppresses the address (and,
 * for replies, its domain) at once, cancels any queued follow-up, and
 * marks the address opted out for every other Update Night sender.
 */
import {
	emailDomain,
	hashEmail,
	maskEmail,
	normalizeEmail,
} from "./address.ts";
import type { OutreachStore } from "./store.ts";
import type { SuppressionReason } from "./types.ts";

export async function suppressAddress(
	store: OutreachStore,
	input: {
		by: string | null;
		email: string;
		reason: SuppressionReason;
		withDomain: boolean;
	}
): Promise<void> {
	const email = normalizeEmail(input.email);
	const emailHash = hashEmail(email);
	const domain = emailDomain(email);
	const masked = maskEmail(email);
	await store.addSuppression({
		kind: "address",
		key: emailHash,
		masked,
		reason: input.reason,
		by: input.by,
	});
	if (input.withDomain) {
		await store.addSuppression({
			kind: "domain",
			key: domain,
			masked: domain,
			reason: input.reason,
			by: input.by,
		});
	}
	await store.optOutShared(email);
	const stopped = await store.stopTargets(
		input.withDomain ? { domain } : { emailHash }
	);
	await store.logEvent(
		"suppressed",
		`${masked}${input.withDomain ? " and its domain" : ""} (${input.reason}), ${stopped} open target(s) stopped`,
		input.by
	);
}

/** Suppresses a whole domain by hand (admin). */
export async function suppressDomain(
	store: OutreachStore,
	input: { by: string; domain: string; reason: SuppressionReason }
): Promise<void> {
	const domain = input.domain.trim().toLowerCase();
	await store.addSuppression({
		kind: "domain",
		key: domain,
		masked: domain,
		reason: input.reason,
		by: input.by,
	});
	const stopped = await store.stopTargets({ domain });
	await store.logEvent(
		"suppressed",
		`domain ${domain} (${input.reason}), ${stopped} open target(s) stopped`,
		input.by
	);
}
