import { describe, expect, it } from "bun:test";
import { newsletterProvider, providerBlocker } from "./provider.ts";
import { OutboxNewsletterProvider } from "./provider-outbox.ts";

const KEY = "re_test_key";

describe("newsletterProvider", () => {
	it("is Resend by default and needs its key", () => {
		expect(providerBlocker({})).toBe("RESEND_KEY is not set");
		expect(newsletterProvider({})).toBeNull();
		expect(newsletterProvider({ RESEND_KEY: KEY })?.name).toBe("resend");
		expect(
			newsletterProvider({ RESEND_KEY: KEY, NEWSLETTER_PROVIDER: "resend" })
				?.name
		).toBe("resend");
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
			providerBlocker({ NEWSLETTER_PROVIDER: "usesend", RESEND_KEY: KEY })
		).toBe("NEWSLETTER_PROVIDER must be resend or outbox");
	});
});
