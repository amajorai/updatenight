/**
 * One run of a campaign's invites or reminders: check the stop, pick the
 * recipients, apply today's cap, and for each planned email write an
 * OutboundEmail row and hand the message to the provider.
 *
 * In this branch every row has status "dry-run" and the provider must be a
 * dry-run one; the run throws for any other before it reads anything.
 */
import type { OutboundEmailKind } from "@updatenight/types/deals";
import {
	COUNTED_STATUSES,
	DAY_MS,
	DEFAULT_DEAL_INVITE_CONFIG,
	type DealInviteConfig,
} from "./config.ts";
import { dailyCap, remainingToday, stopReason, utcDayStart } from "./limits.ts";
import type { EmailProvider } from "./provider.ts";
import {
	listedMerchantKeys,
	type SkipReason,
	selectRecipients,
} from "./recipients.ts";
import type { DealInviteStore } from "./store.ts";
import { type InviteLinks, renderDealEmail } from "./template.ts";

export interface DealInviteRunOptions {
	campaignSlug: string;
	config?: DealInviteConfig;
	kind: OutboundEmailKind;
	links: InviteLinks;
	now: Date;
	provider: EmailProvider;
	store: DealInviteStore;
}

export interface DealInviteRunResult {
	/** Eligible contacts left for another day by the cap. */
	capped: number;
	/** Today's cap for this campaign. */
	dailyCap: number;
	/** Contacts that pass every rule. */
	eligible: number;
	/** Failures of the provider; their rows get status "failed". */
	failed: number;
	/** Rows written (dry-run) by this run. */
	planned: number;
	/** Counted emails of today (UTC) before this run, every campaign. */
	sentToday: number;
	skipped: Partial<Record<SkipReason, number>>;
	/** Set when the campaign is stopped (now or before); nothing was planned. */
	stopped?: string;
}

function emptyResult(): DealInviteRunResult {
	return {
		eligible: 0,
		planned: 0,
		capped: 0,
		failed: 0,
		dailyCap: 0,
		sentToday: 0,
		skipped: {},
	};
}

function errorText(error: unknown): string {
	const message = error instanceof Error ? error.message : String(error);
	return message.slice(0, 500);
}

export async function runDealInvites(
	options: DealInviteRunOptions
): Promise<DealInviteRunResult> {
	const { store, provider, kind, now, links } = options;
	const config = options.config ?? DEFAULT_DEAL_INVITE_CONFIG;
	if (provider.dryRun !== true) {
		throw new Error(
			"This build has no send path: deal invites only run with the dry-run provider"
		);
	}
	const campaign = await store.findCampaign(options.campaignSlug);
	if (!campaign) {
		throw new Error(`No campaign with slug ${options.campaignSlug}`);
	}
	if (campaign.status === "closed") {
		throw new Error(`Campaign ${campaign.slug} is closed`);
	}

	const result = emptyResult();
	if (campaign.sendingStopAt) {
		result.stopped = campaign.sendingStopReason ?? "sending stopped";
		return result;
	}
	const reason = stopReason(config, await store.sendStats(campaign._id));
	if (reason) {
		await store.stopCampaignSending(campaign._id, reason, now);
		result.stopped = reason;
		return result;
	}

	const [contacts, deals, invitedIds, remindedIds] = await Promise.all([
		store.candidateContacts(),
		store.dealsOfCampaign(campaign._id),
		store.contactIdsEmailed(campaign._id, "invite", COUNTED_STATUSES),
		store.contactIdsEmailed(campaign._id, "reminder", COUNTED_STATUSES),
	]);
	const selection = selectRecipients({
		campaign,
		contacts,
		kind,
		invitedIds,
		remindedIds,
		listedMerchants: listedMerchantKeys(deals),
	});
	result.eligible = selection.eligible.length;
	result.skipped = selection.skipped;

	const dayStart = utcDayStart(now);
	const [firstEmailAt, sentToday] = await Promise.all([
		store.firstEmailAt(campaign._id, COUNTED_STATUSES),
		store.countEmailsBetween(
			dayStart,
			new Date(dayStart.getTime() + DAY_MS),
			COUNTED_STATUSES
		),
	]);
	result.dailyCap = dailyCap(config, firstEmailAt, now);
	result.sentToday = sentToday;
	const allowed = remainingToday(result.dailyCap, sentToday);
	const batch = selection.eligible.slice(0, allowed);
	result.capped = selection.eligible.length - batch.length;

	for (const contact of batch) {
		const email = await renderDealEmail(kind, contact, campaign, links);
		const id = await store.insertEmail({
			merchantContactId: contact._id,
			campaignId: campaign._id,
			kind,
			templateVersion: email.templateVersion,
			to: contact.email.trim(),
			subject: email.subject,
			status: "dry-run",
			provider: provider.name,
		});
		result.planned++;
		try {
			const providerId = await provider.send({
				outboundEmailId: id,
				campaignSlug: campaign.slug,
				kind,
				from: config.from,
				to: contact.email.trim(),
				subject: email.subject,
				text: email.text,
				html: email.html,
				templateVersion: email.templateVersion,
			});
			await store.updateEmail(id, { providerId });
		} catch (error) {
			result.failed++;
			await store.updateEmail(id, {
				status: "failed",
				error: errorText(error),
			});
		}
	}
	return result;
}
