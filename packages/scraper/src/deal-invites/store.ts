/**
 * Everything the invite run reads and writes, behind one interface, so the
 * rules are tested against an in-memory store and the real one is a thin
 * layer over the deals models.
 */
import type {
	DealKind,
	DealSource,
	DealStatus,
	MerchantConsentSource,
	OutboundEmailKind,
	OutboundEmailStatus,
} from "@updatenight/types/deals";

export interface InviteCampaign {
	_id: string;
	countries: string[];
	endsAt: Date;
	inviteAt: Date;
	kinds: DealKind[];
	name: string;
	reminderAt: Date;
	sendingStopAt?: Date;
	sendingStopReason?: string;
	slug: string;
	startsAt: Date;
	status: string;
}

export interface InviteContact {
	_id: string;
	bounced?: boolean;
	complained?: boolean;
	/** Set with consentSource when the merchant opted in to campaign mail. */
	consentAt?: Date;
	consentSource?: MerchantConsentSource;
	email: string;
	emailSource?: string;
	invitedCampaignIds?: string[];
	/** Not on the model yet; see DEFAULT_CONTACT_KIND. */
	kind?: DealKind;
	lastInvitedAt?: Date;
	merchantName?: string;
	merchantUrl: string;
	optedOut?: boolean;
}

/** The fields of a campaign deal that decide whether its merchant listed. */
export interface CampaignDealRef {
	merchantUrl: string;
	rejected: boolean;
	source: DealSource;
	status: DealStatus;
}

export interface NewOutboundEmail {
	campaignId: string;
	kind: OutboundEmailKind;
	merchantContactId: string;
	provider: string;
	status: OutboundEmailStatus;
	subject: string;
	templateVersion: string;
	to: string;
}

export interface OutboundEmailPatch {
	error?: string;
	providerId?: string;
	sentAt?: Date;
	status?: OutboundEmailStatus;
}

export interface CampaignSendStats {
	bounced: number;
	complained: number;
	/** Emails the provider accepted: sent, bounced or complained. */
	sent: number;
}

export interface DealInviteStore {
	/** Every contact; the run applies the rules and counts each skip. */
	candidateContacts(): Promise<InviteContact[]>;
	/** Contacts that have an email of this kind and these statuses. */
	contactIdsEmailed(
		campaignId: string,
		kind: OutboundEmailKind,
		statuses: readonly OutboundEmailStatus[]
	): Promise<Set<string>>;
	/** Rows of these statuses created in [start, end), every campaign. */
	countEmailsBetween(
		start: Date,
		end: Date,
		statuses: readonly OutboundEmailStatus[]
	): Promise<number>;
	/** Every deal of the campaign, any status. */
	dealsOfCampaign(campaignId: string): Promise<CampaignDealRef[]>;
	findCampaign(slug: string): Promise<InviteCampaign | null>;
	/** When the campaign's first email of these statuses was created. */
	firstEmailAt(
		campaignId: string,
		statuses: readonly OutboundEmailStatus[]
	): Promise<Date | null>;
	insertEmail(row: NewOutboundEmail): Promise<string>;
	/**
	 * Notes on the contact that an email of the campaign was handed to a
	 * provider that delivers: lastInvitedAt and the campaign in
	 * invitedCampaignIds. Never called for a dry run.
	 */
	markInvited(contactId: string, campaignId: string, at: Date): Promise<void>;
	/**
	 * The contact as it is now, read again right before its email, so an
	 * unsubscribe or bounce that came in during the run is honoured.
	 */
	reloadContact(contactId: string): Promise<InviteContact | null>;
	sendStats(campaignId: string): Promise<CampaignSendStats>;
	/** Sets the stop once; an existing stop and its reason are kept. */
	stopCampaignSending(
		campaignId: string,
		reason: string,
		at: Date
	): Promise<void>;
	updateEmail(id: string, patch: OutboundEmailPatch): Promise<void>;
}

// biome-ignore lint/suspicious/noExplicitAny: mongoose models are passed in
type Model = any;
// biome-ignore lint/suspicious/noExplicitAny: lean mongoose rows
type Row = any;

export interface DealInviteModels {
	Campaign: Model;
	Deal: Model;
	MerchantContact: Model;
	OutboundEmail: Model;
}

function asContact(row: Row): InviteContact {
	return {
		_id: String(row._id),
		email: String(row.email ?? ""),
		emailSource: row.emailSource ?? undefined,
		merchantUrl: String(row.merchantUrl ?? ""),
		merchantName: row.merchantName ?? undefined,
		optedOut: Boolean(row.optedOut),
		bounced: Boolean(row.bounced),
		complained: Boolean(row.complained),
		consentAt: row.consentAt ?? undefined,
		consentSource: row.consentSource ?? undefined,
		lastInvitedAt: row.lastInvitedAt ?? undefined,
		invitedCampaignIds: (row.invitedCampaignIds ?? []).map(String),
		kind: row.kind ?? undefined,
	};
}

const CONTACT_FIELDS = {
	merchantUrl: 1,
	merchantName: 1,
	email: 1,
	emailSource: 1,
	optedOut: 1,
	bounced: 1,
	complained: 1,
	consentAt: 1,
	consentSource: 1,
	lastInvitedAt: 1,
	invitedCampaignIds: 1,
	kind: 1,
} as const;

function asCampaign(row: Row): InviteCampaign {
	return {
		_id: String(row._id),
		slug: String(row.slug),
		name: String(row.name),
		countries: row.countries ?? [],
		kinds: row.kinds ?? [],
		startsAt: row.startsAt,
		endsAt: row.endsAt,
		inviteAt: row.inviteAt,
		reminderAt: row.reminderAt,
		status: String(row.status),
		sendingStopAt: row.sendingStopAt ?? undefined,
		sendingStopReason: row.sendingStopReason ?? undefined,
	};
}

/** The store over the deals models (local database only from the CLI). */
export function createMongoStore(models: DealInviteModels): DealInviteStore {
	const { Campaign, Deal, MerchantContact, OutboundEmail } = models;
	return {
		async findCampaign(slug) {
			const row = await Campaign.findOne({ slug }).lean();
			return row ? asCampaign(row) : null;
		},
		async candidateContacts() {
			const rows: Row[] = await MerchantContact.find({}, CONTACT_FIELDS).lean();
			return rows.map(asContact);
		},
		async contactIdsEmailed(campaignId, kind, statuses) {
			const ids: unknown[] = await OutboundEmail.distinct("merchantContactId", {
				campaignId,
				kind,
				status: { $in: statuses },
			});
			return new Set(ids.map(String));
		},
		async dealsOfCampaign(campaignId) {
			const rows: Row[] = await Deal.find(
				{ campaignId },
				{ merchantUrl: 1, source: 1, status: 1, rejectedAt: 1 }
			).lean();
			return rows.map((row) => ({
				merchantUrl: String(row.merchantUrl ?? ""),
				source: row.source,
				status: row.status,
				rejected: Boolean(row.rejectedAt),
			}));
		},
		countEmailsBetween(start, end, statuses) {
			return OutboundEmail.countDocuments({
				createdAt: { $gte: start, $lt: end },
				status: { $in: statuses },
			});
		},
		async firstEmailAt(campaignId, statuses) {
			const row = await OutboundEmail.findOne(
				{ campaignId, status: { $in: statuses } },
				{ createdAt: 1 }
			)
				.sort({ createdAt: 1 })
				.lean();
			return row?.createdAt ?? null;
		},
		async sendStats(campaignId) {
			const [sent, bounced, complained] = await Promise.all([
				OutboundEmail.countDocuments({
					campaignId,
					status: { $in: ["sent", "bounced", "complained"] },
				}),
				OutboundEmail.countDocuments({ campaignId, status: "bounced" }),
				OutboundEmail.countDocuments({ campaignId, status: "complained" }),
			]);
			return { sent, bounced, complained };
		},
		async stopCampaignSending(campaignId, reason, at) {
			await Campaign.updateOne(
				{ _id: campaignId, sendingStopAt: { $exists: false } },
				{ $set: { sendingStopAt: at, sendingStopReason: reason } }
			);
		},
		async reloadContact(contactId) {
			const row = await MerchantContact.findById(
				contactId,
				CONTACT_FIELDS
			).lean();
			return row ? asContact(row) : null;
		},
		async insertEmail(row) {
			const created = await OutboundEmail.create(row);
			return String(created._id);
		},
		async updateEmail(id, patch) {
			await OutboundEmail.updateOne({ _id: id }, { $set: patch });
		},
		async markInvited(contactId, campaignId, at) {
			await MerchantContact.updateOne(
				{ _id: contactId },
				{
					$set: { lastInvitedAt: at },
					$addToSet: { invitedCampaignIds: campaignId },
				}
			);
		},
	};
}
