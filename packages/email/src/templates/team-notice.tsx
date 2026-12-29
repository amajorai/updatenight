import { Fragment } from "react";
import { EmailLayout, Paragraph } from "../components/layout.tsx";
import { copyFor, type Locale } from "../copy.ts";
import { renderEmail } from "../render.ts";

const BLANK_LINE_RE = /\n\s*\n/;

export interface TeamNoticeEmailProps {
	locale?: Locale;
	siteUrl: string;
	subject: string;
	/** The notice as plain text; a blank line starts a new paragraph. */
	text: string;
}

interface NoticePart<Content> {
	content: Content;
	/** Its place in the notice, which never changes once it is written. */
	id: string;
}

function placed<Content>(parts: Content[]): NoticePart<Content>[] {
	return parts.map((content, place) => ({ content, id: String(place) }));
}

/** The notice in paragraphs of lines, without the empty ones. */
export function noticeParagraphs(text: string): string[][] {
	return text
		.split(BLANK_LINE_RE)
		.map((part) =>
			part
				.split("\n")
				.map((line) => line.trim())
				.filter(Boolean)
		)
		.filter((lines) => lines.length > 0);
}

/**
 * A notice to the team's own inbox. Parts of it, such as a sponsor's name,
 * come from other people, so all of it is only ever text.
 */
export function TeamNoticeEmail({
	locale,
	siteUrl,
	subject,
	text,
}: TeamNoticeEmailProps) {
	return (
		<EmailLayout
			heading={subject}
			locale={locale}
			preview={subject}
			reason={copyFor(locale).teamNotice.reason}
			siteUrl={siteUrl}
		>
			{placed(noticeParagraphs(text)).map((part) => (
				<Paragraph key={part.id}>
					{placed(part.content).map((line) => (
						<Fragment key={line.id}>
							{line.id === "0" ? null : <br />}
							{line.content}
						</Fragment>
					))}
				</Paragraph>
			))}
		</EmailLayout>
	);
}

export function renderTeamNotice(props: TeamNoticeEmailProps) {
	return renderEmail(props.subject, <TeamNoticeEmail {...props} />);
}
