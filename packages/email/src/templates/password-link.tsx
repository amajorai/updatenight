import {
	ActionButton,
	EmailLayout,
	LinkFallback,
	Note,
	Paragraph,
} from "../components/layout.tsx";
import { copyFor, type Locale } from "../copy.ts";
import { renderEmail } from "../render.ts";

export interface PasswordLinkEmailProps {
	email: string;
	locale?: Locale;
	siteUrl: string;
	url: string;
}

// The link of "Forgot password" and of "Set a password". Anybody can ask for
// it for any address, so it says a password was asked for and that nothing
// changes unless the reader opens it.
export function PasswordLinkEmail({
	email,
	locale,
	siteUrl,
	url,
}: PasswordLinkEmailProps) {
	const all = copyFor(locale);
	const copy = all.password;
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

export function renderPasswordLink(props: PasswordLinkEmailProps) {
	return renderEmail(
		copyFor(props.locale).password.subject,
		<PasswordLinkEmail {...props} />
	);
}
