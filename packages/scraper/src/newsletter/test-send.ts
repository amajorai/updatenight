/**
 * A test email of an issue to one address (the admin's own), for an admin
 * to read the issue in a real mail program before it goes out. It has no
 * delivery row, no open pixel and no tracked links. Like every email of the
 * list it carries the one-click unsubscribe headers and footer links, signed
 * for the reader row of its address (send-store.ts, testReaderId), so they
 * work. It needs the token secret: an issue that could not go to readers is
 * not worth a test.
 */
import { randomUUID } from "node:crypto";
import { readNewsletterTokenKeys } from "@updatenight/db/newsletter-tokens";
import { errorText } from "../error-text.ts";
import { isValidAddress, normalizeAddress } from "./addresses.ts";
import { deliveryBlockers, readSettings } from "./automation.ts";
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
import type { SendStore } from "./send-store.ts";
import { mongoSendStore } from "./send-store-mongo.ts";

type Env = Record<string, string | undefined>;

export interface TestSendDeps {
	env?: Env;
	/** The provider; by default the one the settings name. */
	provider?: NewsletterProvider;
	store?: Pick<SendStore, "loadIssue" | "testReaderId">;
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
	const links = testLinks({
		keys: readNewsletterTokenKeys(env),
		settings: read.settings,
		slug: issue.slug,
		subscriberId: await store.testReaderId(address),
	});
	const message = await issueMessage({
		issue,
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
