/**
 * Test helpers for outreach: a queued target, a provider that records
 * what it would send, and send deps around the memory store. Nothing here
 * talks to the network.
 */
import { emailDomain, hashEmail, maskEmail } from "./address.ts";
import type { PageReader } from "./checks.ts";
import { type OutreachEnv, outreachConfigFromEnv } from "./config.ts";
import type { OutreachDirectory } from "./directory.ts";
import { createMemoryOutreachStore } from "./memory-store.ts";
import type { SendDeps } from "./run-send.ts";
import type { NewTarget } from "./store.ts";
import type { Segment } from "./types.ts";
import type { MailProvider, OutgoingEmail } from "./usesend.ts";

export const FIXED_NOW = new Date("2026-12-14T02:00:00.000Z");

/** The useSend settings with test values, so a provider exists. */
export const USESEND_TEST_ENV: OutreachEnv = {
	OUTREACH_USESEND_API_KEY: "test-key",
	OUTREACH_USESEND_URL: "https://usesend.test",
};

/** A made-up key and address, so every test email has its opt-out link. */
export const OPT_OUT_TEST_ENV: OutreachEnv = {
	BETTER_AUTH_URL: "https://api.example.test",
	NEWSLETTER_TOKEN_SECRET: "outreach-opt-out-test-secret-0123456789",
};

export function newTarget(
	email: string,
	segment: Segment = "P2",
	readAt: Date = FIXED_NOW
): NewTarget {
	return {
		category: "Developer tools",
		categoryUrl: null,
		company: "Example Labs",
		contactPurpose: "contact",
		country: "unknown",
		domain: emailDomain(email),
		email,
		emailHash: hashEmail(email),
		emailMasked: maskEmail(email),
		emailReadAt: readAt,
		emailSourceText: email,
		emailSourceUrl: `https://${emailDomain(email)}/contact`,
		entryId: null,
		extra: {},
		foundVia: "Hacker News",
		greeting: "Hi there",
		listingUrl: null,
		origin: "import",
		project: "Example",
		region: "americas",
		rejectReason: null,
		segment,
		status: "queued",
		timezone: null,
		views30d: null,
	};
}

/** A provider that records every email it is asked to send. */
export function recordingProvider(): MailProvider & { sent: OutgoingEmail[] } {
	const sent: OutgoingEmail[] = [];
	return {
		sent,
		latestStatus: () => Promise.resolve("SENT"),
		send(email) {
			sent.push(email);
			return Promise.resolve({ providerId: `p-${sent.length}` });
		},
	};
}

function notReachedText(name: string): string {
	return `${name} must not be reached while sending is off`;
}

/** Directory and page reader that fail the test if anything reads them. */
export const untouchedDirectory = new Proxy({} as OutreachDirectory, {
	get: (_target, key) => () =>
		Promise.reject(new Error(notReachedText(`directory.${String(key)}`))),
});

export const untouchedPages: PageReader = {
	read: () => Promise.reject(new Error(notReachedText("pages.read"))),
};

export function sendDeps(
	env: OutreachEnv,
	overrides: Partial<SendDeps> = {}
): {
	deps: SendDeps;
	memory: ReturnType<typeof createMemoryOutreachStore>;
	provider: ReturnType<typeof recordingProvider>;
} {
	const memory = createMemoryOutreachStore({ now: () => FIXED_NOW });
	const provider = recordingProvider();
	return {
		memory,
		provider,
		deps: {
			config: outreachConfigFromEnv(env),
			directory: untouchedDirectory,
			now: () => FIXED_NOW,
			owner: "test",
			pages: untouchedPages,
			provider,
			store: memory.store,
			...overrides,
		},
	};
}
