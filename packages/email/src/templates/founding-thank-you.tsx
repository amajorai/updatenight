import { Card } from "../components/cards.tsx";
import {
	ActionButton,
	EmailLayout,
	Eyebrow,
	Paragraph,
} from "../components/layout.tsx";
import { copyFor, type Locale } from "../copy.ts";
import { mailName } from "../mail-name.ts";
import { renderEmail } from "../render.ts";
import { siteLink } from "../site-link.ts";

export interface FoundingThankYouEmailProps {
	locale?: Locale;
	name?: string;
	siteUrl: string;
}

/** Sent once, when a Founding Lifetime purchase lands. */
export function FoundingThankYouEmail({
	locale,
	name,
	siteUrl,
}: FoundingThankYouEmailProps) {
	const copy = copyFor(locale).founding;
	return (
		<EmailLayout
			heading={copy.heading(mailName(name))}
			locale={locale}
			preview={copy.preview}
			reason={copy.reason}
			siteUrl={siteUrl}
		>
			<Paragraph>{copy.intro}</Paragraph>
			<Eyebrow>{copy.perksTitle}</Eyebrow>
			{copy.perks.map((perk, index) => (
				<Card first={index === 0} key={perk} title={perk} variant="item" />
			))}
			<ActionButton href={siteLink(siteUrl, "/account")}>
				{copy.button}
			</ActionButton>
			<Paragraph>{copy.outro}</Paragraph>
		</EmailLayout>
	);
}

export function renderFoundingThankYou(props: FoundingThankYouEmailProps) {
	return renderEmail(
		copyFor(props.locale).founding.subject,
		<FoundingThankYouEmail {...props} />
	);
}
