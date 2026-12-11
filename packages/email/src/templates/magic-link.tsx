import {
	ActionButton,
	EmailLayout,
	LinkFallback,
	Note,
	Paragraph,
} from "../components/layout.tsx";
import { copyFor, type Locale } from "../copy.ts";
import { renderEmail } from "../render.ts";

export interface MagicLinkEmailProps {
	email: string;
	expiresInMinutes?: number;
	locale?: Locale;
	siteUrl: string;
	url: string;
}

/** A one-tap sign-in link the reader asked for. */
export function MagicLinkEmail({
	email,
	expiresInMinutes = 15,
	locale,
	siteUrl,
	url,
}: MagicLinkEmailProps) {
	const all = copyFor(locale);
	const copy = all.magicLink;
	return (
		<EmailLayout
			heading={copy.heading}
			locale={locale}
			preview={copy.preview}
			reason={copy.reason}
			siteUrl={siteUrl}
		>
			<Paragraph>{copy.body(email)}</Paragraph>
			<ActionButton href={url}>{copy.button}</ActionButton>
			<LinkFallback href={url} label={all.common.pasteLink} />
			<Note>{all.common.linkLife(expiresInMinutes)}</Note>
			<Note>{copy.ignore}</Note>
		</EmailLayout>
	);
}

export function renderMagicLink(props: MagicLinkEmailProps) {
	return renderEmail(
		copyFor(props.locale).magicLink.subject,
		<MagicLinkEmail {...props} />
	);
}
