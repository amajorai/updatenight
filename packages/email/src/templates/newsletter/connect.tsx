import {
	ActionButton,
	EmailLayout,
	Note,
	Paragraph,
} from "../../components/layout.tsx";
import { renderHtml } from "../../render.ts";

/**
 * The words of the mail to somebody who already gets the digest, when an
 * account with their address asks for it. The scraper package writes the
 * plain text version from the same words.
 */
export const CONNECT_COPY = {
	subject: "Connect the digest to your Update Night account",
	preview: "An account with this address asked to connect the digest.",
	heading: "Connect the digest to your account",
	body: "You already get the Update Night digest. An account with this address asked to connect it, so you can change what you get on the site.",
	button: "Connect the digest",
	linkLife: (days: number) =>
		`The link works for ${days} days. Open it while you are signed in to that account.`,
	ignore:
		"Was that not you? Ignore this email. Your subscription stays as it is.",
	reason:
		"You got this because an account with this address asked to connect the digest.",
} as const;

export interface NewsletterConnectEmailProps {
	/** The one link of the mail. */
	connectUrl: string;
	/** How many days the link works. */
	days: number;
	siteUrl: string;
}

/**
 * The mail that connects a reader to an account. It has no "never send to
 * this address" link: the reader wants the digest, and somebody else may
 * have asked for this mail.
 */
export function NewsletterConnectEmail({
	connectUrl,
	days,
	siteUrl,
}: NewsletterConnectEmailProps) {
	return (
		<EmailLayout
			heading={CONNECT_COPY.heading}
			preview={CONNECT_COPY.preview}
			reason={CONNECT_COPY.reason}
			siteUrl={siteUrl}
		>
			<Paragraph>{CONNECT_COPY.body}</Paragraph>
			<ActionButton href={connectUrl}>{CONNECT_COPY.button}</ActionButton>
			<Note>{CONNECT_COPY.linkLife(days)}</Note>
			<Note>{CONNECT_COPY.ignore}</Note>
		</EmailLayout>
	);
}

/** The HTML of the connect mail. */
export function renderNewsletterConnectHtml(
	props: NewsletterConnectEmailProps
): Promise<string> {
	return renderHtml(<NewsletterConnectEmail {...props} />);
}
