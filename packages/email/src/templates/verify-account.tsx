import {
	ActionButton,
	EmailLayout,
	LinkFallback,
	Note,
	Paragraph,
} from "../components/layout.tsx";
import { copyFor, type Locale } from "../copy.ts";
import { renderEmail } from "../render.ts";

export interface VerifyAccountEmailProps {
	email: string;
	locale?: Locale;
	siteUrl: string;
	url: string;
}

// Sent at every sign-up with a password, and by POST
// /api/auth/send-verification-email, which answers for any address. So the mail says plainly that somebody made an account, and must
// not read like a sign-in link the reader asked for.
export function VerifyAccountEmail({
	email,
	locale,
	siteUrl,
	url,
}: VerifyAccountEmailProps) {
	const all = copyFor(locale);
	const copy = all.verify;
	return (
		<EmailLayout
			heading={copy.heading}
			locale={locale}
			preview={copy.preview}
			reason={copy.reason}
			siteUrl={siteUrl}
		>
			<Paragraph>{copy.body(email)}</Paragraph>
			<Paragraph>{copy.effect}</Paragraph>
			<ActionButton href={url}>{copy.button}</ActionButton>
			<LinkFallback href={url} label={all.common.pasteLink} />
			<Note>{copy.ignore}</Note>
			<Note>{all.common.linkLife(60)}</Note>
		</EmailLayout>
	);
}

export function renderVerifyAccount(props: VerifyAccountEmailProps) {
	return renderEmail(
		copyFor(props.locale).verify.subject,
		<VerifyAccountEmail {...props} />
	);
}
