import { SPONSORSHIP_TIERS, type SponsorshipSlot } from "@updatenight/config";
import {
	isSponsorKind,
	SPONSOR_KIND_LABELS,
	sponsorPriceText,
} from "@updatenight/config/sponsor-plans";
import { serverSiteUrl } from "@updatenight/env/site";

/** What a sponsor gave on the form after checkout, with what the row knows. */
export interface OnboardedSponsor {
	adCopy?: string;
	buyerEmail?: string;
	companyName?: string;
	ctaText?: string;
	ctaUrl?: string;
	entryId?: unknown;
	kind?: string;
	logoUrl?: string;
	slot: SponsorshipSlot;
	status?: string;
	websiteUrl?: string;
}

export interface TeamNotice {
	replyTo?: string;
	subject: string;
	text: string;
}

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function line(label: string, value: unknown): string[] {
	const text = typeof value === "string" ? value.trim() : value;
	if (text === undefined || text === null || text === "") {
		return [];
	}
	return [`${label}: ${String(text)}`];
}

/**
 * The notice the team gets when a sponsor sends the form after checkout:
 * what was bought, whether the payment arrived, everything the sponsor gave,
 * and where to review it.
 */
export function sponsorNotice(
	sponsor: OnboardedSponsor,
	siteUrl: string = serverSiteUrl()
): TeamNotice {
	const tier = SPONSORSHIP_TIERS[sponsor.slot];
	const company = sponsor.companyName?.trim() || "No company name";
	const buyer = sponsor.buyerEmail?.trim();
	const text = [
		"A sponsor sent the form after checkout. The advertise page says we review it within 24 hours.",
		"",
		`Placement: ${tier.name} (${sponsorPriceText(sponsor.slot)})`,
		...line(
			"Kind of entry",
			isSponsorKind(sponsor.kind)
				? SPONSOR_KIND_LABELS[sponsor.kind]
				: sponsor.kind
		),
		`Payment: ${sponsor.status === "active" ? "received" : "not confirmed yet"}`,
		...line("Company", sponsor.companyName),
		...line("Website", sponsor.websiteUrl),
		...line("Logo", sponsor.logoUrl),
		...line("Button text", sponsor.ctaText),
		...line("Button link", sponsor.ctaUrl),
		...line("Text", sponsor.adCopy),
		...line("Entry", sponsor.entryId ? String(sponsor.entryId) : undefined),
		...line("Buyer email", buyer),
		"",
		`Review it and link the entry: ${siteUrl}/admin/sponsorships`,
	].join("\n");
	return {
		subject: `New sponsor to review: ${company} (${tier.name})`,
		text,
		...(buyer && EMAIL.test(buyer) ? { replyTo: buyer } : {}),
	};
}

/**
 * Tells the team about a sponsor that sent the form, through the site's
 * mailer. Never throws: the sponsor's details are already saved, so a mail
 * that fails is logged and the form still succeeds. Returns whether it went.
 */
export async function notifySponsorOnboarded(
	sponsor: OnboardedSponsor
): Promise<boolean> {
	try {
		const { sendTeamNotice } = await import("@updatenight/email");
		await sendTeamNotice(sponsorNotice(sponsor));
		return true;
	} catch (error) {
		console.error(
			"[sponsorships] the team notice was not sent:",
			error instanceof Error ? error.message : "unknown error"
		);
		return false;
	}
}
