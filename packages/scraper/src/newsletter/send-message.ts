/**
 * One email of an issue as it is handed to the provider: the rendered words,
 * the sender and reply-to of the settings, and the unsubscribe headers. The
 * send loop and the test send both build their message here, so a test
 * email is the email a reader gets, except for its tracking.
 */
import type {
	IssueBanner,
	IssueContent,
	NewsletterKind,
} from "@updatenight/types/newsletter";
import type { NewsletterSettings } from "./config.ts";
import { unsubscribeHeaders } from "./list-headers.ts";
import type { NewsletterMessage } from "./provider.ts";
import { type RenderLinks, renderIssue } from "./template.ts";

const TEST_SUBJECT_PREFIX = "[Test] ";

export interface IssueMessageInput {
	idempotencyKey: string;
	issue: {
		banner?: IssueBanner;
		content: IssueContent;
		kind: NewsletterKind;
		periodKey: string;
	};
	links: RenderLinks;
	/**
	 * Where a mail program posts the one-click unsubscribe (RFC 8058): the
	 * signed address of the reader the email goes to.
	 */
	oneClickUnsubscribeUrl: string;
	settings: Pick<NewsletterSettings, "from" | "replyTo">;
	test?: boolean;
	to: string;
}

export async function issueMessage(
	input: IssueMessageInput
): Promise<NewsletterMessage> {
	const { banner, content, kind, periodKey } = input.issue;
	const rendered = await renderIssue(
		{ banner, content, kind, periodKey },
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
		headers: unsubscribeHeaders(input.oneClickUnsubscribeUrl),
		idempotencyKey: input.idempotencyKey,
	};
}
