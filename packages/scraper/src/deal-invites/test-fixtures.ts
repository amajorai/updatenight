/**
 * Fixtures for the deal invite tests: a 12.12 campaign with fixed dates,
 * contacts, fake links and an in-memory store.
 */
import type { OutboundEmailStatus } from "@updatenight/types/deals";
import type {
	CampaignDealRef,
	DealInviteStore,
	InviteCampaign,
	InviteContact,
	NewOutboundEmail,
	OutboundEmailPatch,
} from "./store.ts";
import type { InviteLinks } from "./template.ts";

export const CAMPAIGN_ID = "c1212";

export function campaign12(
	extra: Partial<InviteCampaign> = {}
): InviteCampaign {
	return {
		_id: CAMPAIGN_ID,
		slug: "12-12-2026",
		name: "12.12",
		countries: ["SG", "MY"],
		kinds: ["software"],
		startsAt: new Date("2026-12-11T16:00:00.000Z"),
		endsAt: new Date("2026-12-12T15:59:59.000Z"),
		inviteAt: new Date("2026-11-12T00:00:00.000Z"),
		reminderAt: new Date("2026-12-05T00:00:00.000Z"),
		status: "open",
		...extra,
	};
}

let nextContact = 0;
export function contact(
	host: string,
	extra: Partial<InviteContact> = {}
): InviteContact {
	nextContact++;
	return {
		_id: `m${String(nextContact).padStart(4, "0")}`,
		merchantUrl: `https://${host}/`,
		merchantName: undefined,
		email: `hello@${host}`,
		emailSource: `https://${host}/contact`,
		optedOut: false,
		bounced: false,
		complained: false,
		invitedCampaignIds: [],
		...extra,
	};
}

/** An owner who opted in by submitting a deal: the useSend route. */
export function consentedContact(
	host: string,
	extra: Partial<InviteContact> = {}
): InviteContact {
	return contact(host, {
		consentAt: new Date("2026-11-01T00:00:00.000Z"),
		consentSource: "deal_submitted",
		...extra,
	});
}

export const fakeLinks: InviteLinks = (c, camp) => ({
	formUrl: `https://form.test/${camp.slug}/${c._id}`,
	unsubscribeUrl: `https://unsub.test/${c._id}`,
});

export interface StoredEmail extends NewOutboundEmail {
	_id: string;
	createdAt: Date;
	error?: string;
	providerId?: string;
	sentAt?: Date;
}

/** A store over plain arrays, with the same semantics as the mongo one. */
export class MemoryStore implements DealInviteStore {
	campaigns: InviteCampaign[] = [];
	contacts: InviteContact[] = [];
	deals: (CampaignDealRef & { campaignId: string })[] = [];
	emails: StoredEmail[] = [];
	/** createdAt for rows the run inserts. */
	clock: Date;

	constructor(clock: Date) {
		this.clock = clock;
	}

	/** Adds a row as if an earlier run wrote it. */
	seedEmail(
		contactId: string,
		status: OutboundEmailStatus,
		createdAt: Date,
		extra: Partial<StoredEmail> = {}
	): void {
		this.emails.push({
			_id: `seed${this.emails.length}`,
			merchantContactId: contactId,
			campaignId: CAMPAIGN_ID,
			kind: "invite",
			templateVersion: "old",
			to: "x@example.com",
			subject: "s",
			provider: "test",
			status,
			createdAt,
			...extra,
		});
	}

	findCampaign(slug: string) {
		return Promise.resolve(this.campaigns.find((c) => c.slug === slug) ?? null);
	}

	candidateContacts() {
		return Promise.resolve([...this.contacts]);
	}

	contactIdsEmailed(
		campaignId: string,
		kind: string,
		statuses: readonly OutboundEmailStatus[]
	) {
		return Promise.resolve(
			new Set(
				this.emails
					.filter(
						(e) =>
							e.campaignId === campaignId &&
							e.kind === kind &&
							statuses.includes(e.status)
					)
					.map((e) => e.merchantContactId)
			)
		);
	}

	countEmailsBetween(
		start: Date,
		end: Date,
		statuses: readonly OutboundEmailStatus[]
	) {
		return Promise.resolve(
			this.emails.filter(
				(e) =>
					e.createdAt >= start &&
					e.createdAt < end &&
					statuses.includes(e.status)
			).length
		);
	}

	dealsOfCampaign(campaignId: string) {
		return Promise.resolve(
			this.deals.filter((d) => d.campaignId === campaignId)
		);
	}

	firstEmailAt(campaignId: string, statuses: readonly OutboundEmailStatus[]) {
		const times = this.emails
			.filter((e) => e.campaignId === campaignId && statuses.includes(e.status))
			.map((e) => e.createdAt.getTime());
		return Promise.resolve(times.length ? new Date(Math.min(...times)) : null);
	}

	insertEmail(row: NewOutboundEmail) {
		const id = `row${this.emails.length}`;
		this.emails.push({ ...row, _id: id, createdAt: this.clock });
		return Promise.resolve(id);
	}

	markInvited(contactId: string, campaignId: string, at: Date) {
		const found = this.contacts.find((c) => c._id === contactId);
		if (found) {
			found.lastInvitedAt = at;
			found.invitedCampaignIds = [
				...new Set([...(found.invitedCampaignIds ?? []), campaignId]),
			];
		}
		return Promise.resolve();
	}

	reloadContact(contactId: string) {
		const found = this.contacts.find((c) => c._id === contactId);
		return Promise.resolve(found ? { ...found } : null);
	}

	sendStats(campaignId: string) {
		const rows = this.emails.filter((e) => e.campaignId === campaignId);
		return Promise.resolve({
			sent: rows.filter((e) =>
				["sent", "bounced", "complained"].includes(e.status)
			).length,
			bounced: rows.filter((e) => e.status === "bounced").length,
			complained: rows.filter((e) => e.status === "complained").length,
		});
	}

	stopCampaignSending(campaignId: string, reason: string, at: Date) {
		const found = this.campaigns.find((c) => c._id === campaignId);
		if (found && !found.sendingStopAt) {
			found.sendingStopAt = at;
			found.sendingStopReason = reason;
		}
		return Promise.resolve();
	}

	updateEmail(id: string, patch: OutboundEmailPatch) {
		const row = this.emails.find((e) => e._id === id);
		if (row) {
			Object.assign(row, patch);
		}
		return Promise.resolve();
	}
}
