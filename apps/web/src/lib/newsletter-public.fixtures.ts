/**
 * The public newsletter switch in the tests of the web app. Pages and routes
 * read NEWSLETTER_PUBLIC_ENABLED from the environment of the running server,
 * so these set it in the environment of the test process, the way a host
 * does, and never pass a boolean to the code under test.
 */
import { NEWSLETTER_PUBLIC_ENV } from "@updatenight/config/newsletter";

/** The values a test sets: unset, the one value that is on, and a wrong one. */
export const SWITCH_VALUES = {
	off: undefined,
	on: "true",
	wrong: "1",
} as const;

/** Sets the switch to a raw value; undefined removes it from the environment. */
export function setNewsletterSwitch(value: string | undefined): void {
	if (value === undefined) {
		delete process.env[NEWSLETTER_PUBLIC_ENV];
	} else {
		process.env[NEWSLETTER_PUBLIC_ENV] = value;
	}
}

/** Sets the switch on or off. */
export function turnNewsletterSwitch(on: boolean): void {
	setNewsletterSwitch(on ? SWITCH_VALUES.on : SWITCH_VALUES.off);
}

/**
 * Notes the value the test process started with and answers the function
 * that puts it back, for the file's afterAll.
 */
export function keepNewsletterSwitch(): () => void {
	const original = process.env[NEWSLETTER_PUBLIC_ENV];
	return () => setNewsletterSwitch(original);
}
