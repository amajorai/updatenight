import { Link, Section } from "@react-email/components";
import { BaseLayout, Content, Paragraph } from "../components/layout.tsx";
import { copyFor, type Locale } from "../copy.ts";
import { renderHtml } from "../render.ts";
import { light, SANS } from "../theme.ts";

export interface DealInviteEmailProps {
	/** The line under the form link: featured spots and their price. */
	featured: string;
	/** The owner form of this merchant. */
	formUrl: string;
	/** "Hi Acme team,". */
	greeting: string;
	/** The paragraph that leads to the form link. */
	intro: string;
	locale?: Locale;
	/** Who sends the mail and where, for the footer. */
	senderLine: string;
	siteUrl: string;
	/** The page with a button that stops these mails. */
	unsubscribeUrl: string;
	/** Why this address gets the mail: its opt-in, or its public listing. */
	why: string;
}

/**
 * A deal invite or reminder to a merchant. The words come from the deals
 * plan in the scraper package (deal-invites/template.ts), which also writes
 * the plain text version, the subject and the unsubscribe headers; this is
 * only the look. It says the same words as the plain text and adds none,
 * so the approved template version still covers it. The merchant name is
 * only ever text.
 */
export function DealInviteEmail({
	featured,
	formUrl,
	greeting,
	intro,
	locale,
	senderLine,
	siteUrl,
	unsubscribeUrl,
	why,
}: DealInviteEmailProps) {
	const copy = copyFor(locale).dealInvite;
	return (
		<BaseLayout
			footer={{
				links: [{ href: unsubscribeUrl, label: copy.unsubscribe }],
				linksLead: copy.dontWant,
				postalAddress: senderLine,
				reason: why,
				replyLine: false,
			}}
			locale={locale}
			preview={intro}
			siteUrl={siteUrl}
		>
			<Content top={32}>
				<Paragraph>{greeting}</Paragraph>
				<Paragraph>{intro}</Paragraph>
				<Section className="un-box" style={formBox}>
					<Link className="un-link" href={formUrl} style={formLink}>
						{formUrl}
					</Link>
				</Section>
				<Paragraph>{featured}</Paragraph>
			</Content>
		</BaseLayout>
	);
}

const formBox = {
	backgroundColor: light.surface,
	border: `1px solid ${light.border}`,
	borderRadius: 14,
	margin: "4px 0 20px",
	padding: "16px 18px",
};

const formLink = {
	color: light.ink,
	fontFamily: SANS,
	fontSize: 15,
	fontWeight: 600,
	lineHeight: "22px",
	textDecoration: "underline",
	wordBreak: "break-all" as const,
};

/** The HTML of a deal invite or reminder. */
export function renderDealInviteHtml(
	props: DealInviteEmailProps
): Promise<string> {
	return renderHtml(<DealInviteEmail {...props} />);
}
