/**
 * A test email of an issue to one address (the admin's own, or an internal
 * test address, internal-test-send.ts), for an admin to read the issue in a
 * real mail program before it goes out. It has no delivery row, no open
 * pixel and no tracked links. Like every email of the list it carries the
 * one-click unsubscribe headers and footer links, signed for the reader row
 * of its address (send-store.ts, testReader), so they work. It needs the
 * token secret and the provider: an issue that could not go to readers is
 * not worth a test. It needs neither switch (automation.ts).
 *
 * An address that bounced, was marked as spam or left by its own hand gets
 * no test email either. The row made for a test address (unsubscribed, but
 * it never left) is no reason to refuse.
 */
import { randomUUID } from "node:crypto";
import { readNewsletterTokenKeys } from "@updatenight/db/newsletter-tokens";
import { errorText } from "../error-text.ts";
import { isValidAddress, normalizeAddress } from "./addresses.ts";
import { deliveryBlockers, readSettings } from "./automation.ts";
import { sampleContent } from "./for-you-content.ts";
import { testLinks } from "./links.ts";
import {
	type NewsletterProvider,
	newsletterProvider,
	ProviderAnswerLostError,
	ProviderDuplicateError,
	ProviderKeyError,
	ProviderRejectError,
} from "./provider.ts";
import { NewsletterSendError } from "./send-error.ts";
import { issueMessage } from "./send-message.ts";
import type { SendStore, TestReader } from "./send-store.ts";
import { mongoSendStore } from "./send-store-mongo.ts";

type Env = Record<string, string | undefined>;

export interface TestSendDeps {
	env?: Env;
	/** The provider; by default the one the settings name. */
	provider?: NewsletterProvider;
	store?: Pick<SendStore, "loadIssue" | "testReader">;
}

export const TEST_ADDRESS_REFUSED =
	"This address bounced, was marked as spam or unsubscribed, so it gets no test email";

/** Whether the reader row of an address keeps a test email from it. */
export function refusesTestMail(reader: TestReader): boolean {
	if (reader.status === "bounced" || reader.status === "complained") {
		return true;
	}
	return reader.status === "unsubscribed" && reader.left;
}

/** What an admin reads when the provider did not take the test email. */
function providerFailure(error: unknown): NewsletterSendError {
	if (error instanceof ProviderKeyError) {
		return new NewsletterSendError(
			"The email provider refused the key or the sending domain"
		);
	}
	if (error instanceof ProviderRejectError) {
		return new NewsletterSendError(
			`The email provider refused this email (${errorText(error, 200)})`
		);
	}
	if (error instanceof ProviderAnswerLostError) {
		// Every test email has a key of its own, so a second try is a second
		// email: the admin is told to look before sending one.
		return new NewsletterSendError(
			"The email provider did not answer in time, so the test email may still arrive. Look in the inbox before you send another"
		);
	}
	return new NewsletterSendError(
		"The email provider could not be reached, try again in a minute"
	);
}

export async function sendIssueTest(
	issueId: string,
	to: string,
	deps: TestSendDeps = {}
): Promise<{ providerId: string }> {
	const env = deps.env ?? process.env;
	const address = normalizeAddress(to);
	if (!isValidAddress(address)) {
		throw new NewsletterSendError("The test address is not a valid address");
	}
	const blockers = deliveryBlockers(env);
	const read = readSettings(env);
	const provider = deps.provider ?? newsletterProvider(env);
	if (blockers.length > 0 || !read.ok || !provider) {
		throw new NewsletterSendError(blockers.join("; "));
	}
	const store = deps.store ?? mongoSendStore;
	const issue = await store.loadIssue(issueId);
	if (!issue) {
		throw new NewsletterSendError("There is no such issue");
	}
	const reader = await store.testReader(address);
	if (refusesTestMail(reader)) {
		throw new NewsletterSendError(TEST_ADDRESS_REFUSED);
	}
	const links = testLinks({
		keys: readNewsletterTokenKeys(env),
		settings: read.settings,
		slug: issue.slug,
		subscriberId: reader.id,
	});
	const message = await issueMessage({
		issue:
			issue.kind === "for-you"
				? { ...issue, content: sampleContent(issue.content) }
				: issue,
		links,
		oneClickUnsubscribeUrl: links.oneClickUnsubscribeUrl,
		settings: read.settings,
		to: address,
		test: true,
		idempotencyKey: `test-${issue.id}-${randomUUID()}`,
	});
	try {
		return { providerId: await provider.send(message) };
	} catch (error) {
		if (error instanceof ProviderDuplicateError) {
			// Every test email has its own key, so this cannot repeat one.
			throw new NewsletterSendError("The email provider already took it");
		}
		throw providerFailure(error);
	}
}
