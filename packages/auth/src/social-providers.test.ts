import { describe, expect, test } from "bun:test";

import { getConfiguredSocialProviders } from "./social-providers";

describe("getConfiguredSocialProviders", () => {
	test("only enables providers with both credentials", () => {
		expect(
			getConfiguredSocialProviders({
				githubClientId: "github-id",
				githubClientSecret: "github-secret",
				googleClientId: "google-id",
			})
		).toEqual({
			github: {
				clientId: "github-id",
				clientSecret: "github-secret",
			},
		});
	});

	test("returns no providers when no credentials are configured", () => {
		expect(getConfiguredSocialProviders({})).toEqual({});
	});
});
