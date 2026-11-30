/**
 * One run of a campaign's invites or reminders: check the stop, pick the
 * recipients, apply today's cap, and for each planned email write an
 * OutboundEmail row and hand the message to the provider.
 *
 * In this branch every row has status "dry-run" and both providers must be
 * dry-run ones; the run throws for any other before it reads anything.
 * Every message goes through sendRouted, which picks Resend only for a
 * contact that opted in and the cold route for the rest. While the cold
 * path is off, contacts without consent are skipped.
 */
import type { OutboundEmailKind } from "@updatenight/types/deals";
import {
	COUNTED_STATUSES,
	DAY_MS,
	DEFAULT_DEAL_INVITE_CONFIG,
	type DealInviteConfig,
} from "./config.ts";
import { dailyCap, remainingToday, stopReason, utcDayStart } from "./limits.ts";
import {
	type EmailProviders,
	PROVIDER_ROUTES,
	type ProviderRoute,
} from "./provider.ts";
import {
	listedMerchantKeys,
	type SkipReason,
	selectRecipients,
} from "./recipients.ts";
import { routeFor, sendRouted } from "./route.ts";
import type { DealInviteStore, InviteContact } from "./store.ts";
import { type InviteLinks, renderDealEmail } from "./template.ts";

export interface DealInviteRunOptions {
	campaignSlug: string;
	config?: DealInviteConfig;
	kind: OutboundEmailKind;
	links: InviteLinks;
	now: Date;
	/** One provider per route; both must be dry runs in this build. */
	providers: EmailProviders;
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
	/** Rows written per route: Resend for opted-in contacts, else cold. */
	plannedByRoute: Record<ProviderRoute, number>;
	/** Counted emails of today (UTC) before this run, every campaign. */
	sentToday: number;
	skipped: Partial<Record<SkipReason, number>>;
	/** Set when the campaign is stopped (now or before); nothing was planned. */
	stopped?: string;
	/**
	 * Contacts that opted out, bounced or complained (or were deleted)
	 * between the selection and their email: no row, nothing sent.
	 */
	withdrawn: number;
}

function emptyResult(): DealInviteRunResult {
	return {
		eligible: 0,
		planned: 0,
		plannedByRoute: { resend: 0, cold: 0 },
		capped: 0,
		failed: 0,
		dailyCap: 0,
		sentToday: 0,
		skipped: {},
		withdrawn: 0,
	};
}

/** The contact as it is now, or null when it may no longer be mailed. */
async function stillMailable(
	store: DealInviteStore,
	contactId: string
): Promise<InviteContact | null> {
	const fresh = await store.reloadContact(contactId);
	if (!fresh || fresh.optedOut || fresh.bounced || fresh.complained) {
		return null;
	}
	return fresh;
}

function errorText(error: unknown): string {
	const message = error instanceof Error ? error.message : String(error);
	return message.slice(0, 500);
}

export async function runDealInvites(
	options: DealInviteRunOptions
): Promise<DealInviteRunResult> {
	const { store, providers, kind, now, links } = options;
	const config = options.config ?? DEFAULT_DEAL_INVITE_CONFIG;
	for (const route of PROVIDER_ROUTES) {
		if (providers[route]?.dryRun !== true) {
			throw new Error(
				"This build has no send path: deal invites only run with dry-run providers"
			);
		}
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
		coldPathEnabled: config.coldPathEnabled,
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
		// Read the contact again: an unsubscribe, bounce or complaint that
		// came in during the run wins over the selection.
		const fresh = await stillMailable(store, contact._id);
		if (!fresh) {
			result.withdrawn++;
			continue;
		}
		const route = routeFor(fresh);
		const email = await renderDealEmail(kind, fresh, campaign, links);
		const to = fresh.email.trim();
		const id = await store.insertEmail({
			merchantContactId: fresh._id,
			campaignId: campaign._id,
			kind,
			templateVersion: email.templateVersion,
			to,
			subject: email.subject,
			status: "dry-run",
			provider: providers[route].name,
		});
		result.planned++;
		result.plannedByRoute[route]++;
		try {
			const sent = await sendRouted(
				providers,
				fresh,
				{
					outboundEmailId: id,
					campaignSlug: campaign.slug,
					kind,
					to,
					subject: email.subject,
					headers: email.headers,
					text: email.text,
					html: email.html,
					templateVersion: email.templateVersion,
				},
				config
			);
			await store.updateEmail(id, { providerId: sent.providerId });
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
