import {
	ActionButton,
	EmailLayout,
	Note,
	Paragraph,
} from "../components/layout.tsx";
import { copyFor, type Locale } from "../copy.ts";
import { renderEmail } from "../render.ts";
import { siteLink } from "../site-link.ts";

export interface JobMatchEmailProps {
	companyName: string;
	locale?: Locale;
	/** The page that turns these mails off. Left out, no link. */
	manageUrl?: string;
	/** Why the job fits the reader, one line each. */
	reasons: string[];
	siteUrl: string;
	/** The job's own page is /jobs/<slug>. */
	slug: string;
	title: string;
}

/**
 * A new job fits a reader who is open to work. The title and the company
 * come from the team that posted, so they are only ever text, and the one
 * link goes to the job page on Update Night, never to the team's own link.
 */
export function JobMatchEmail({
	companyName,
	locale,
	manageUrl,
	reasons,
	siteUrl,
	slug,
	title,
}: JobMatchEmailProps) {
	const copy = copyFor(locale).jobMatch;
	return (
		<EmailLayout
			heading={copy.heading}
			links={manageUrl ? [{ href: manageUrl, label: copy.turnOff }] : []}
			locale={locale}
			preview={copy.preview(title, companyName)}
			reason={copy.reason}
			siteUrl={siteUrl}
		>
			<Paragraph>{copy.body(title, companyName)}</Paragraph>
			{reasons.length > 0 ? <Paragraph>{copy.why}</Paragraph> : null}
			{reasons.map((reason) => (
				<Note key={reason}>{reason}</Note>
			))}
			<ActionButton
				href={siteLink(siteUrl, `/jobs/${encodeURIComponent(slug)}`)}
			>
				{copy.button}
			</ActionButton>
		</EmailLayout>
	);
}

export function renderJobMatch(props: JobMatchEmailProps) {
	return renderEmail(
		copyFor(props.locale).jobMatch.subject(props.title),
		<JobMatchEmail {...props} />
	);
}
