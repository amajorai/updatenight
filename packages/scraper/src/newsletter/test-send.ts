/**
 * A test email of an issue to one address, for an admin to read the issue
 * in a real mail program before it goes out. It has no delivery row, no
 * open pixel and no tracked links, and its unsubscribe links lead to the
 * newsletter page, where nothing changes without a token. It still needs
 * the token secret: an issue that could not go to readers is not worth a
 * test.
 */
import { randomUUID } from "node:crypto";
import { errorText } from "../error-text.ts";
import { deliveryBlockers, readSettings } from "./automation.ts";
import { isValidAddress, normalizeAddress } from "./import-rows.ts";
import { plainLinks } from "./links.ts";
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
	store?: Pick<SendStore, "loadIssue">;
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
	const issue = await (deps.store ?? mongoSendStore).loadIssue(issueId);
	if (!issue) {
		throw new NewsletterSendError("There is no such issue");
	}
	const links = plainLinks(read.settings, issue.slug);
	const message = await issueMessage({
		issue,
		links,
		oneClickUnsubscribeUrl: null,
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
