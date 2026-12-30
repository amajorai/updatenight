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

export interface WelcomeEmailProps {
	locale?: Locale;
	name?: string;
	siteUrl: string;
}

/** Sent once, right after sign-up. */
export function WelcomeEmail({ locale, name, siteUrl }: WelcomeEmailProps) {
	const copy = copyFor(locale).welcome;
	return (
		<EmailLayout
			heading={copy.heading(mailName(name))}
			locale={locale}
			preview={copy.preview}
			reason={copy.reason}
			siteUrl={siteUrl}
		>
			<Paragraph>{copy.intro}</Paragraph>
			<Eyebrow>{copy.movesTitle}</Eyebrow>
			{copy.moves.map((move, index) => (
				<Card
					body={move.body}
					first={index === 0}
					href={siteLink(siteUrl, move.path)}
					index={index + 1}
					key={move.path}
					title={move.title}
					variant="item"
				/>
			))}
			<ActionButton href={siteLink(siteUrl)}>{copy.button}</ActionButton>
		</EmailLayout>
	);
}

export function renderWelcome(props: WelcomeEmailProps) {
	return renderEmail(
		copyFor(props.locale).welcome.subject,
		<WelcomeEmail {...props} />
	);
}
