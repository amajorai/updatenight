import { describe, expect, it } from "bun:test";
import { SecretBoxError } from "../secret-box.ts";
import {
	openLink,
	SOCIAL_LINKS_ENV,
	SOCIAL_LINKS_KEY_ENV,
	sealLink,
	socialLinksConfig,
} from "./config.ts";

const KEY = "k".repeat(32);

describe("socialLinksConfig", () => {
	it("is off without the switch or a long enough key", () => {
		expect(socialLinksConfig({})).toBeNull();
		expect(socialLinksConfig({ [SOCIAL_LINKS_ENV]: "true" })).toBeNull();
		expect(socialLinksConfig({ [SOCIAL_LINKS_KEY_ENV]: KEY })).toBeNull();
		expect(
			socialLinksConfig({
				[SOCIAL_LINKS_ENV]: "true",
				[SOCIAL_LINKS_KEY_ENV]: "k".repeat(31),
			})
		).toBeNull();
	});

	it("is on with both, and sends members back to the web host", () => {
		const config = socialLinksConfig({
			[SOCIAL_LINKS_ENV]: "true",
			[SOCIAL_LINKS_KEY_ENV]: KEY,
		});
		expect(config?.redirectUri).toBe(
			`${config?.siteUrl}/api/social-links/mastodon/callback`
		);
	});

	it("seals a sign-in that only the same key opens", () => {
		const config = { encryptionKey: KEY, redirectUri: "", siteUrl: "" };
		const sealed = sealLink({ appPassword: "secret-words" }, config);
		expect(sealed).not.toContain("secret-words");
		expect(openLink<{ appPassword: string }>(sealed, config)).toEqual({
			appPassword: "secret-words",
		});
		expect(() =>
			openLink(sealed, { ...config, encryptionKey: "z".repeat(32) })
		).toThrow(SecretBoxError);
	});
});
