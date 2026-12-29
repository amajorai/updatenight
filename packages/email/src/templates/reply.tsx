import {
	ActionButton,
	EmailLayout,
	Note,
	Quote,
} from "../components/layout.tsx";
import { copyFor, type Locale } from "../copy.ts";
import { renderEmail } from "../render.ts";
import { siteLink } from "../site-link.ts";

/** How much of a reply the mail quotes; the rest is on the site. */
export const REPLY_QUOTE_MAX = 280;

const WHITESPACE_RE = /\s+/g;

/** The reply as one short paragraph, cut at a word with an ellipsis. */
export function quoteOf(text: string): string {
	const flat = text.replace(WHITESPACE_RE, " ").trim();
	if (flat.length <= REPLY_QUOTE_MAX) {
		return flat;
	}
	const cut = flat.slice(0, REPLY_QUOTE_MAX);
	const space = cut.lastIndexOf(" ");
	return `${(space > REPLY_QUOTE_MAX / 2 ? cut.slice(0, space) : cut).trimEnd()}…`;
}

export interface ReplyEmailProps {
	locale?: Locale;
	/** The page that turns these mails off. Left out, no link. */
	manageUrl?: string;
	/** The post that got the reply: its page is /posts/<id>. */
	postId: string;
	/** The post's title, when it has one. */
	postTitle?: string;
	replierName: string;
	/** What they wrote, as plain text. */
	replyText: string;
	siteUrl: string;
}

/**
 * Someone replied to the reader's post. The name, the title and the reply
 * come from other people, so they are only ever text, and the one link is
 * built from the post id with the site address.
 */
export function ReplyEmail({
	locale,
	manageUrl,
	postId,
	postTitle,
	replierName,
	replyText,
	siteUrl,
}: ReplyEmailProps) {
	const copy = copyFor(locale).reply;
	const quote = quoteOf(replyText);
	return (
		<EmailLayout
			heading={copy.heading(replierName)}
			links={manageUrl ? [{ href: manageUrl, label: copy.turnOff }] : []}
			locale={locale}
			preview={quote || copy.heading(replierName)}
			reason={copy.reason}
			siteUrl={siteUrl}
		>
			<Note>{postTitle ? copy.onPost(postTitle) : copy.onYourPost}</Note>
			{quote ? <Quote>{quote}</Quote> : null}
			<ActionButton
				href={siteLink(siteUrl, `/posts/${encodeURIComponent(postId)}`)}
			>
				{copy.button}
			</ActionButton>
		</EmailLayout>
	);
}

export function renderReply(props: ReplyEmailProps) {
	return renderEmail(
		copyFor(props.locale).reply.subject(props.replierName),
		<ReplyEmail {...props} />
	);
}
