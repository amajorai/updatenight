/**
 * Deals a signed-in member proposes for a sale, without the personal link
 * of an invite. A proposal is stored as a draft with the source "member",
 * so it lands in the review list of the admin page and shows nowhere until
 * an admin publishes it. There is no payment step, and no email address is
 * asked for, stored or sent back.
 */
import { DEAL_CHECKOUT_DOMAINS, DEAL_FORM_LIMITS } from "@updatenight/config";
import { takesProposals } from "@updatenight/db/deals-seasons";
import type { DealKind } from "@updatenight/types/deals";
import type { Context } from "hono";
import { Hono } from "hono";
import {
	buildOwnerDeal,
	DealFormError,
	formIssues,
	type OwnerDealInput,
} from "../lib/deal-form.ts";
import {
	dealProposalInput,
	type ProposalCampaign,
	proposalMerchant,
	proposalState,
} from "../lib/deal-proposal.ts";
import {
	admitDealSubmit,
	PublicWriteLimitError,
	publicWriteIdentity,
} from "../lib/public-writes.ts";
import { requireUserMiddleware } from "../middleware/guards.ts";
import type { AppEnv } from "../types.ts";

const dealsPropose = new Hono<AppEnv>();

type Ctx = Context<AppEnv>;
type Row = Record<string, unknown> & { _id: unknown };

const CAMPAIGN_SELECT =
	"slug name startsAt endsAt inviteAt countries kinds status";
const PROPOSAL_SELECT =
	"campaignId headline merchantName status rejectedAt endsAt createdAt";
/** A member's own proposals shown at most, the newest first. */
const PROPOSALS_SHOWN = 20;

dealsPropose.use("/propose", requireUserMiddleware());

function memberId(c: Ctx): string {
	return (c.get("user") as { id: string }).id;
}

function asCampaign(row: Row): ProposalCampaign {
	return {
		_id: String(row._id),
		slug: String(row.slug),
		name: String(row.name),
		startsAt: row.startsAt as Date,
		endsAt: row.endsAt as Date,
		inviteAt: row.inviteAt as Date,
		countries: (row.countries as string[] | undefined) ?? [],
		kinds: (row.kinds as DealKind[] | undefined) ?? [],
		status: String(row.status),
	};
}

/** How many deals the member already proposed for the campaign. */
async function proposedCount(
	userId: string,
	campaignId: string
): Promise<number> {
	const { Deal } = await import("@updatenight/db");
	return Deal.countDocuments({ proposedBy: userId, campaignId });
}

// The sales that take deals now, the limits the server applies, and where
// the member's own proposals stand.
dealsPropose.get("/propose", async (c) => {
	const now = new Date();
	const userId = memberId(c);
	const { Campaign, Deal } = await import("@updatenight/db");
	const [campaignRows, dealRows] = (await Promise.all([
		Campaign.find({ endsAt: { $gt: now }, status: { $ne: "closed" } })
			.select(CAMPAIGN_SELECT)
			.sort({ startsAt: 1 })
			.lean(),
		Deal.find({ proposedBy: userId })
			.select(PROPOSAL_SELECT)
			.sort({ createdAt: -1 })
			.limit(PROPOSALS_SHOWN)
			.lean(),
	])) as unknown as [Row[], Row[]];
	const open = campaignRows
		.map(asCampaign)
		.filter((campaign) => takesProposals(campaign, now));
	const submitted = await Promise.all(
		open.map((campaign) => proposedCount(userId, campaign._id))
	);
	c.header("Cache-Control", "no-store");
	return c.json({
		campaigns: open.map((campaign, index) => ({
			slug: campaign.slug,
			name: campaign.name,
			startsAt: campaign.startsAt,
			endsAt: campaign.endsAt,
			countries: campaign.countries,
			kinds: campaign.kinds,
			submitted: submitted[index] ?? 0,
			remaining: Math.max(
				0,
				DEAL_FORM_LIMITS.dealsPerMerchantPerCampaign - (submitted[index] ?? 0)
			),
		})),
		limits: DEAL_FORM_LIMITS,
		checkoutDomains: DEAL_CHECKOUT_DOMAINS,
		proposals: dealRows.map((deal) => ({
			id: String(deal._id),
			headline: deal.headline,
			merchantName: deal.merchantName,
			createdAt: deal.createdAt,
			state: proposalState(
				{
					endsAt: deal.endsAt as Date,
					rejectedAt: deal.rejectedAt as Date | null | undefined,
					status: String(deal.status),
				},
				now
			),
		})),
	});
});

function wrongFields(c: Ctx, fields: Record<string, string>) {
	return c.json({ error: "Check the marked fields.", fields }, 400);
}

async function admitProposal(
	c: Ctx,
	userId: string,
	campaignId: string
): Promise<boolean> {
	try {
		await admitDealSubmit(
			`user:${userId}:${campaignId}`,
			publicWriteIdentity(c.req.raw.headers, userId)
		);
		return true;
	} catch (error) {
		if (error instanceof PublicWriteLimitError) {
			return false;
		}
		throw error;
	}
}

// Stores the proposal as a draft. An admin publishes it after a check.
dealsPropose.post("/propose", async (c) => {
	const now = new Date();
	const userId = memberId(c);
	c.header("Cache-Control", "no-store");
	const parsed = dealProposalInput.safeParse(
		await c.req.json().catch(() => null)
	);
	if (!parsed.success) {
		return wrongFields(c, formIssues(parsed.error));
	}
	const body = parsed.data;
	const { Campaign, createDeal, DealInputError } = await import(
		"@updatenight/db"
	);
	const row = (await Campaign.findOne({ slug: body.campaign })
		.select(CAMPAIGN_SELECT)
		.lean()) as unknown as Row | null;
	const campaign = row ? asCampaign(row) : null;
	if (!(campaign && takesProposals(campaign, now))) {
		return c.json(
			{ error: "This sale does not take deals right now.", reason: "closed" },
			409
		);
	}
	let input: OwnerDealInput;
	try {
		input = buildOwnerDeal(body, campaign, proposalMerchant(body));
	} catch (error) {
		if (error instanceof DealFormError) {
			return wrongFields(c, { [error.field]: error.message });
		}
		throw error;
	}
	if (!(await admitProposal(c, userId, campaign._id))) {
		return c.json({ error: "Too many submits. Try again in an hour." }, 429);
	}
	const limit = DEAL_FORM_LIMITS.dealsPerMerchantPerCampaign;
	if ((await proposedCount(userId, campaign._id)) >= limit) {
		return c.json(
			{
				error: `You already proposed ${limit} deals for this sale.`,
				reason: "limit",
			},
			409
		);
	}
	let result: Awaited<ReturnType<typeof createDeal>>;
	try {
		// createDeal forces a draft without a paid position for source "member".
		result = await createDeal(input, {
			source: "member",
			proposedBy: userId,
			now,
		});
	} catch (error) {
		if (error instanceof DealInputError) {
			return wrongFields(c, { [error.field]: error.message });
		}
		throw error;
	}
	if (!result.created) {
		return c.json(
			{
				error: "Somebody already sent in this deal link for this sale.",
				reason: "duplicate",
			},
			409
		);
	}
	return c.json({ ok: true, deal: { id: result.id, status: "draft" } }, 201);
});

export { dealsPropose };
