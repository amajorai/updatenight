import { describe, expect, it } from "bun:test";
import { newsletterProvider, providerBlocker } from "./provider.ts";
import { OutboxNewsletterProvider } from "./provider-outbox.ts";

const KEY = "us_test_key";

describe("newsletterProvider", () => {
	it("is useSend by default and needs its key", () => {
		expect(providerBlocker({})).toBe("NEWSLETTER_USESEND_API_KEY is not set");
		expect(newsletterProvider({})).toBeNull();
		expect(newsletterProvider({ NEWSLETTER_USESEND_API_KEY: KEY })?.name).toBe(
			"usesend"
		);
		expect(
			newsletterProvider({
				NEWSLETTER_USESEND_API_KEY: KEY,
				NEWSLETTER_PROVIDER: "usesend",
			})?.name
		).toBe("usesend");
	});

	it("never sends through Resend, whatever key is set", () => {
		expect(newsletterProvider({ RESEND_KEY: KEY })).toBeNull();
		expect(
			providerBlocker({
				NEWSLETTER_PROVIDER: "resend",
				NEWSLETTER_USESEND_API_KEY: KEY,
			})
		).toBe("NEWSLETTER_PROVIDER must be usesend or outbox");
	});

	it("gives the outbox outside production only", () => {
		const outbox = newsletterProvider({
			NEWSLETTER_PROVIDER: "outbox",
			NEWSLETTER_OUTBOX_DIR: "/tmp/outbox-test",
			NODE_ENV: "development",
		});
		expect(outbox).toBeInstanceOf(OutboxNewsletterProvider);
		const production = {
			NEWSLETTER_PROVIDER: "outbox",
			NODE_ENV: "production",
		};
		expect(newsletterProvider(production)).toBeNull();
		expect(providerBlocker(production)).toBe(
			"NEWSLETTER_PROVIDER=outbox only works outside production"
		);
	});

	it("names a provider it does not know", () => {
		expect(
			providerBlocker({
				NEWSLETTER_PROVIDER: "mailgun",
				NEWSLETTER_USESEND_API_KEY: KEY,
			})
		).toBe("NEWSLETTER_PROVIDER must be usesend or outbox");
	});
});
