/**
 * The AI step of the deals stage: for a page the rules call a deal, Claude
 * (subscription login on the operator machine, the same pool as the catalog
 * scrape, never an API key) reads the page and answers with the headline,
 * percent, code, countries and end date as JSON. The stage checks every
 * answer against the page before it uses it.
 */
import type { queryObject } from "@updatenight/ai";
import { z } from "zod";

export const DEALS_AI_TIMEOUT_MS = 120_000;
const AI_PAGE_TEXT_CHARS = 6000;

export const DealAnswerSchema = z.object({
	isDeal: z.boolean().catch(false),
	headline: z.string().catch(""),
	discountPercent: z.number().nullable().catch(null),
	code: z.string().nullable().catch(null),
	countries: z.array(z.string()).catch([]),
	endsAt: z.string().nullable().catch(null),
});

export type DealAnswer = z.infer<typeof DealAnswerSchema>;

export interface DealsAiRequest {
	campaign: { endsAt: Date; name: string; startsAt: Date };
	evidence: readonly string[];
	merchantName: string;
	pageText: string;
	pageUrl: string;
}

export const DEALS_AI_SYSTEM = `You read one page of a software company's website and decide whether it shows a discount that customers can use during a given sale campaign.

Rules:
- Only report what the page says. Never guess or invent a code, percent, country or date.
- isDeal is true only for a price discount or coupon a customer can claim now or during the campaign. It is false for yearly billing savings, student, education, non-profit or open source programmes, free plans, past sales, and pages that only mention a sale without a discount.
- headline: short and plain, at most 100 characters, for example "40% off Pro plans with code TWELVE40". No em dashes.
- discountPercent: the largest percent off the page states for the deal, or null.
- code: the coupon code exactly as written on the page, or null.
- countries: ISO 3166 alpha-2 codes of the countries the page limits the offer to, or [] when it names none.
- endsAt: the end date the page gives for the deal as YYYY-MM-DD, or null.
- Answer with JSON only: {"isDeal":true,"headline":"...","discountPercent":40,"code":"...","countries":[],"endsAt":"2026-12-13"}`;

function day(date: Date): string {
	return date.toISOString().slice(0, 10);
}

export function buildDealsAiPrompt(request: DealsAiRequest): string {
	return [
		`Campaign: ${request.campaign.name}, ${day(request.campaign.startsAt)} to ${day(request.campaign.endsAt)}`,
		`Company: ${request.merchantName}`,
		`Page: ${request.pageUrl}`,
		"<matched_sentences>",
		request.evidence.join("\n"),
		"</matched_sentences>",
		"<page_text>",
		request.pageText.slice(0, AI_PAGE_TEXT_CHARS),
		"</page_text>",
	].join("\n");
}

/** The AI step on the Claude subscription pool, with the triage model. */
export function createDealsAi(
	query: typeof queryObject,
	model: string
): (request: DealsAiRequest) => Promise<DealAnswer> {
	return async (request) =>
		(
			await query(
				buildDealsAiPrompt(request),
				DEALS_AI_SYSTEM,
				DealAnswerSchema,
				DEALS_AI_TIMEOUT_MS,
				{ model }
			)
		).object;
}
