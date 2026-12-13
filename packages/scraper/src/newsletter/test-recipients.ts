/**
 * The internal addresses a test email may go to from the command line or
 * the admin's test route besides the admin's own: NEWSLETTER_TEST_RECIPIENTS,
 * a comma separated list (auth-test@updatenight.com on the API host). Empty
 * or unset, no internal test send is possible. Every address is compared in
 * its normalised form, so a different case or spacing is the same address.
 */
import { isValidAddress, normalizeAddress } from "./addresses.ts";
import { NewsletterSendError } from "./send-error.ts";

type Env = Record<string, string | undefined>;

export const TEST_RECIPIENTS_ENV = "NEWSLETTER_TEST_RECIPIENTS";

export const NO_TEST_RECIPIENTS = `${TEST_RECIPIENTS_ENV} is empty, so no internal test send is possible`;
export const NOT_A_TEST_RECIPIENT = `The address is not on ${TEST_RECIPIENTS_ENV}, so it gets no test email`;

/** The valid addresses of the list, normalised, each once. */
export function testRecipients(env: Env): string[] {
	const listed = (env[TEST_RECIPIENTS_ENV] ?? "")
		.split(",")
		.map(normalizeAddress)
		.filter(isValidAddress);
	return [...new Set(listed)];
}

/**
 * The address as the list has it, or a NewsletterSendError that says why it
 * may not get a test email: the list is empty, or the address is not on it.
 */
export function listedTestAddress(to: string, env: Env): string {
	const listed = testRecipients(env);
	if (listed.length === 0) {
		throw new NewsletterSendError(NO_TEST_RECIPIENTS);
	}
	const address = normalizeAddress(to);
	if (!listed.includes(address)) {
		throw new NewsletterSendError(NOT_A_TEST_RECIPIENT);
	}
	return address;
}
