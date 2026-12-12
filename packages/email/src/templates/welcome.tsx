import {
	ActionButton,
	EmailLayout,
	Eyebrow,
	ListItem,
	Paragraph,
} from "../components/layout.tsx";
import { copyFor, type Locale } from "../copy.ts";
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
			heading={copy.heading(name)}
			locale={locale}
			preview={copy.preview}
			reason={copy.reason}
			siteUrl={siteUrl}
		>
			<Paragraph>{copy.intro}</Paragraph>
			<Eyebrow>{copy.movesTitle}</Eyebrow>
			{copy.moves.map((move) => (
				<ListItem
					body={move.body}
					href={siteLink(siteUrl, move.path)}
					key={move.path}
					title={move.title}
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
