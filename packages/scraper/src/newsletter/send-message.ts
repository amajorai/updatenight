/**
 * One email of an issue as it is handed to the provider: the rendered words,
 * the sender and reply-to of the settings, and the unsubscribe headers. The
 * send loop and the test send both build their message here, so a test
 * email is the email a reader gets, except for its links.
 */
import type {
	IssueContent,
	NewsletterKind,
} from "@updatenight/types/newsletter";
import type { NewsletterSettings } from "./config.ts";
import type { NewsletterMessage } from "./provider.ts";
import { hasPicks } from "./reader-picks.ts";
import { type RenderLinks, renderIssue } from "./template.ts";
import type { ReaderPicks } from "./template-props.ts";

/** The value of List-Unsubscribe-Post that asks for one-click (RFC 8058). */
export const ONE_CLICK_POST = "List-Unsubscribe=One-Click";
const TEST_SUBJECT_PREFIX = "[Test] ";

export interface IssueMessageInput {
	idempotencyKey: string;
	issue: {
		content: IssueContent;
		/**
		 * The reader's own "Picked for you" picks. Absent or empty, the
		 * block is left out of the html and the plain text.
		 */
		forYou?: ReaderPicks;
		kind: NewsletterKind;
		periodKey: string;
	};
	links: RenderLinks;
	/**
	 * Where a mail program posts the one-click unsubscribe. Null for a test
	 * email: it has no reader to unsubscribe, so its header only names the
	 * newsletter page and asks for no post.
	 */
	oneClickUnsubscribeUrl: string | null;
	settings: Pick<NewsletterSettings, "from" | "replyTo">;
	test?: boolean;
	to: string;
}

export function unsubscribeHeaders(
	oneClickUnsubscribeUrl: string | null,
	fallbackUrl: string
): Record<string, string> {
	if (!oneClickUnsubscribeUrl) {
		return { "List-Unsubscribe": `<${fallbackUrl}>` };
	}
	return {
		"List-Unsubscribe": `<${oneClickUnsubscribeUrl}>`,
		"List-Unsubscribe-Post": ONE_CLICK_POST,
	};
}

export async function issueMessage(
	input: IssueMessageInput
): Promise<NewsletterMessage> {
	const { content, forYou, kind, periodKey } = input.issue;
	const rendered = await renderIssue(
		{
			content,
			kind,
			periodKey,
			...(hasPicks(forYou) ? { forYou } : {}),
		},
		input.links
	);
	const subject = content.subject;
	return {
		from: input.settings.from,
		replyTo: input.settings.replyTo,
		to: input.to,
		subject: input.test ? `${TEST_SUBJECT_PREFIX}${subject}` : subject,
		html: rendered.html,
		text: rendered.text,
		headers: unsubscribeHeaders(
			input.oneClickUnsubscribeUrl,
			input.links.unsubscribeUrl
		),
		idempotencyKey: input.idempotencyKey,
	};
}
