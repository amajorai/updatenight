/**
 * One run of a campaign's invites or reminders: check the stop, pick the
 * recipients, apply today's cap, and for each planned email write an
 * OutboundEmail row and hand the message to the provider.
 *
 * A run delivers nothing unless it is given an open send gate (both
 * switches, see send-gate.ts). Without one both providers must be dry-run
 * ones and every row has status "dry-run"; the run throws for any other
 * before it reads anything. The cold route is a dry run whatever the gate
 * says: its provider is not chosen.
 *
 * Every message goes through sendRouted, which picks useSend only for a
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
	NoAnswerError,
	PROVIDER_ROUTES,
	type ProviderRoute,
} from "./provider.ts";
import {
	listedMerchantKeys,
	type SkipReason,
	selectRecipients,
} from "./recipients.ts";
import { routeFor, sendRouted } from "./route.ts";
import { CLOSED_SEND_GATE, gateAllows, type SendGate } from "./send-gate.ts";
import type {
	DealInviteStore,
	InviteCampaign,
	InviteContact,
	OutboundEmailPatch,
} from "./store.ts";
import {
	type InviteLinks,
	renderDealEmail,
	TEMPLATE_VERSION,
} from "./template.ts";

export interface DealInviteRunOptions {
	campaignSlug: string;
	config?: DealInviteConfig;
	/**
	 * The send gate, read from the two switches. Left out means closed:
	 * the run is a dry run and refuses a provider that delivers.
	 */
	gate?: SendGate;
	kind: OutboundEmailKind;
	links: InviteLinks;
	now: Date;
	/** Waits before a failed write is tried again; tests do not wait. */
	pause?: (ms: number) => Promise<void>;
	/**
	 * One provider per route. Both must be dry runs unless the gate is open;
	 * the cold one must be a dry run always.
	 */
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
	/** Rows written by this run (dry-run rows and delivered ones). */
	planned: number;
	/** Rows written per route: useSend for opted-in contacts, else cold. */
	plannedByRoute: Record<ProviderRoute, number>;
	/** Emails this run handed to a provider that delivers. */
	sent: number;
	/** Counted emails of today (UTC) before this run, every campaign. */
	sentToday: number;
	skipped: Partial<Record<SkipReason, number>>;
	/** Set when the campaign is stopped (now or before); nothing was planned. */
	stopped?: string;
	/**
	 * Emails the provider never answered for. Their rows stay "queued", so
	 * nobody is mailed twice, and the run ends at the first one.
	 */
	unanswered: number;
	/**
	 * Contacts that opted out, bounced or complained (or were deleted)
	 * between the selection and their email: no row, nothing sent.
	 */
	withdrawn: number;
}

/** The waits between the tries to write down an email that went out. */
const WRITE_WAITS_MS = [500, 2000];

const pauseFor = (ms: number) =>
	new Promise<void>((resolve) => {
		setTimeout(resolve, ms);
	});

function emptyResult(): DealInviteRunResult {
	return {
		eligible: 0,
		planned: 0,
		plannedByRoute: { optin: 0, cold: 0 },
		capped: 0,
		failed: 0,
		dailyCap: 0,
		sent: 0,
		sentToday: 0,
		skipped: {},
		unanswered: 0,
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

/**
 * Throws unless every provider may be used in this run: a provider that
 * delivers needs the open gate for this build's template, and the cold
 * route never delivers.
 */
function assertProvidersAllowed(
	providers: EmailProviders,
	gate: SendGate
): void {
	for (const route of PROVIDER_ROUTES) {
		if (providers[route]?.dryRun === true) {
			continue;
		}
		if (route === "cold") {
			throw new Error(
				"There is no send path for the cold route: its provider is not chosen, dry run only"
			);
		}
		if (!gateAllows(gate, TEMPLATE_VERSION)) {
			throw new Error(
				"There is no send path while the send gate is closed: deal invites only run with dry-run providers"
			);
		}
	}
}

/** Why this campaign may not send, or null. Stops it when it bounces much. */
async function campaignStop(
	store: DealInviteStore,
	campaign: InviteCampaign,
	config: DealInviteConfig,
	now: Date
): Promise<string | null> {
	if (campaign.sendingStopAt) {
		return campaign.sendingStopReason ?? "sending stopped";
	}
	const reason = stopReason(config, await store.sendStats(campaign._id));
	if (reason) {
		await store.stopCampaignSending(campaign._id, reason, now);
	}
	return reason;
}

/** Counts and stores why an email has no provider id. */
async function recordFailure(
	store: DealInviteStore,
	result: DealInviteRunResult,
	id: string,
	error: unknown
): Promise<void> {
	if (error instanceof NoAnswerError) {
		// The row stays "queued": the email may have gone out.
		result.unanswered++;
		await store.updateEmail(id, { error: errorText(error) });
		return;
	}
	result.failed++;
	await store.updateEmail(id, { status: "failed", error: errorText(error) });
}

async function writeWithRetries(
	write: () => Promise<void>,
	pause: (ms: number) => Promise<void>
): Promise<void> {
	for (const ms of WRITE_WAITS_MS) {
		try {
			return await write();
		} catch {
			await pause(ms);
		}
	}
	return await write();
}

/**
 * Writes down an email the provider took. It is never marked "failed" from
 * here on: "queued" and "sent" both count as invited, "failed" does not, and
 * the contact would be mailed again. When the database stays away the run
 * ends with both ids, so a person can complete the row.
 */
async function recordTaken(
	{ now, pause = pauseFor, store }: DealInviteRunOptions,
	taken: {
		campaignId: string;
		contactId: string;
		delivers: boolean;
		id: string;
		providerId: string;
	}
): Promise<void> {
	const { campaignId, contactId, delivers, id, providerId } = taken;
	const patch: OutboundEmailPatch = delivers
		? { providerId, sentAt: now, status: "sent" }
		: { providerId };
	try {
		await writeWithRetries(() => store.updateEmail(id, patch), pause);
		if (delivers) {
			await writeWithRetries(
				() => store.markInvited(contactId, campaignId, now),
				pause
			);
		}
	} catch (error) {
		throw new Error(
			`Email ${id} was taken as ${providerId} but not written down: ${errorText(error)}`,
			{ cause: error }
		);
	}
}

export async function runDealInvites(
	options: DealInviteRunOptions
): Promise<DealInviteRunResult> {
	const { store, providers, kind, now, links } = options;
	const config = options.config ?? DEFAULT_DEAL_INVITE_CONFIG;
	const gate = options.gate ?? CLOSED_SEND_GATE;
	assertProvidersAllowed(providers, gate);
	const campaign = await store.findCampaign(options.campaignSlug);
	if (!campaign) {
		throw new Error(`No campaign with slug ${options.campaignSlug}`);
	}
	if (campaign.status === "closed") {
		throw new Error(`Campaign ${campaign.slug} is closed`);
	}

	const result = emptyResult();
	const stopped = await campaignStop(store, campaign, config, now);
	if (stopped) {
		result.stopped = stopped;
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
		const delivers = providers[route].dryRun !== true;
		const email = await renderDealEmail(kind, fresh, campaign, links);
		if (delivers && !gateAllows(gate, email.templateVersion)) {
			// The gate approved another wording than the one just rendered.
			throw new Error(
				"The rendered template is not the approved one: nothing sent"
			);
		}
		const to = fresh.email.trim();
		const id = await store.insertEmail({
			merchantContactId: fresh._id,
			campaignId: campaign._id,
			kind,
			templateVersion: email.templateVersion,
			to,
			subject: email.subject,
			// "queued" counts as invited from here on: a run that dies between
			// this row and the provider's answer never mails the contact twice.
			status: delivers ? "queued" : "dry-run",
			provider: providers[route].name,
		});
		result.planned++;
		result.plannedByRoute[route]++;
		let sent: Awaited<ReturnType<typeof sendRouted>>;
		try {
			sent = await sendRouted(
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
		} catch (error) {
			await recordFailure(store, result, id, error);
			if (error instanceof NoAnswerError) {
				break;
			}
			continue;
		}
		result.sent += delivers ? 1 : 0;
		await recordTaken(options, {
			campaignId: campaign._id,
			contactId: fresh._id,
			delivers,
			id,
			providerId: sent.providerId,
		});
	}
	return result;
}
