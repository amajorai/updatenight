/**
 * The rules of a deal a signed-in member proposes without an invite link.
 * The deal itself goes through the same checks as the invite form
 * (deal-form.ts). Only the sale and the merchant come from the body here,
 * so both are checked: the sale must take deals now, and the merchant's
 * website must be a plain https address, which the deal link is held to.
 */
import type { DealKind } from "@updatenight/types/deals";
import { z } from "zod";
import {
	DealFormError,
	dealFormInput,
	dealUrlProblem,
	type FormMerchant,
	hasControlCharacter,
} from "./deal-form.ts";

const MERCHANT_NAME_MAX = 80;
const MERCHANT_URL_MAX = 300;
const CAMPAIGN_SLUG_MAX = 100;
const WHITESPACE_RE = /\s+/g;

export const dealProposalInput = dealFormInput.omit({ inviteMe: true }).extend({
	campaign: z
		.string()
		.trim()
		.min(1, "Choose a sale")
		.max(CAMPAIGN_SLUG_MAX, "Choose a sale"),
	merchantName: z
		.string()
		.trim()
		.min(1, "Enter the name of the product or shop")
		.max(MERCHANT_NAME_MAX, "The name is too long"),
	merchantUrl: z
		.string()
		.trim()
		.min(1, "Enter the website")
		.max(MERCHANT_URL_MAX, "The address is too long"),
});

/**
 * The merchant a member typed in: a name on one line, and the address of its
 * website. Throws a DealFormError that names the field that is wrong.
 */
export function proposalMerchant(body: {
	merchantName: string;
	merchantUrl: string;
}): FormMerchant {
	if (hasControlCharacter(body.merchantName)) {
		throw new DealFormError("merchantName", "Use plain text on one line");
	}
	// Held to its own address, so only the shape of the link can fail.
	const problem = dealUrlProblem(body.merchantUrl, body.merchantUrl);
	if (problem) {
		throw new DealFormError("merchantUrl", problem);
	}
	// A shop on a marketplace has its own path there; a query says nothing.
	const { origin, pathname } = new URL(body.merchantUrl);
	return {
		name: body.merchantName.replace(WHITESPACE_RE, " ").trim(),
		url: `${origin}${pathname}`,
	};
}

export type ProposalState = "ended" | "live" | "refused" | "review";

/** Where a proposal stands, as its own member sees it. */
export function proposalState(
	deal: { endsAt: Date; rejectedAt?: Date | null; status: string },
	now: Date
): ProposalState {
	if (deal.rejectedAt) {
		return "refused";
	}
	if (deal.status === "expired" || deal.endsAt.getTime() <= now.getTime()) {
		return "ended";
	}
	return deal.status === "published" ? "live" : "review";
}

/** A stored campaign that may take proposals. */
export interface ProposalCampaign {
	_id: string;
	countries: string[];
	endsAt: Date;
	inviteAt: Date;
	kinds: DealKind[];
	name: string;
	slug: string;
	startsAt: Date;
	status: string;
}
