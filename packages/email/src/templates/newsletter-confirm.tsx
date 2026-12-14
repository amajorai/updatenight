import {
	ActionButton,
	EmailLayout,
	Note,
	Paragraph,
} from "../components/layout.tsx";
import { copyFor, type Locale } from "../copy.ts";
import { renderHtml } from "../render.ts";

export interface NewsletterConfirmEmailProps {
	/** The one confirm link. It is the only link to it in the mail. */
	confirmUrl: string;
	/** How many days the confirm link works. */
	days: number;
	locale?: Locale;
	siteUrl: string;
	/** The page that stops every mail of the list to this address. */
	unsubscribeUrl: string;
}

/**
 * The double opt-in mail of the newsletter: one button, how long it works,
 * and the way out for whoever got it without asking. The scraper package
 * writes the plain text version and the headers.
 */
export function NewsletterConfirmEmail({
	confirmUrl,
	days,
	locale,
	siteUrl,
	unsubscribeUrl,
}: NewsletterConfirmEmailProps) {
	const copy = copyFor(locale).newsletterConfirm;
	return (
		<EmailLayout
			heading={copy.heading}
			links={[{ href: unsubscribeUrl, label: copy.never }]}
			locale={locale}
			preview={copy.preview}
			reason={copy.reason}
			siteUrl={siteUrl}
		>
			<Paragraph>{copy.body}</Paragraph>
			<ActionButton href={confirmUrl}>{copy.button}</ActionButton>
			<Note>{copy.linkLife(days)}</Note>
			<Note>{copy.ignore}</Note>
		</EmailLayout>
	);
}

/** The HTML of the confirm mail. */
export function renderNewsletterConfirmHtml(
	props: NewsletterConfirmEmailProps
): Promise<string> {
	return renderHtml(<NewsletterConfirmEmail {...props} />);
}
