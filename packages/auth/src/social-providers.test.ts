import { describe, expect, test } from "bun:test";

import {
	configuredSocialProviderIds,
	getConfiguredSocialProviders,
	SOCIAL_PROVIDER_IDS,
	socialProviderEnvironment,
} from "./social-providers";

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
		expect(
			getConfiguredSocialProviders({
				githubClientSecret: "github-secret",
				googleClientId: "google-id",
				googleClientSecret: "google-secret",
			})
		).toEqual({
			google: {
				clientId: "google-id",
				clientSecret: "google-secret",
			},
		});
	});

	test("enables both providers and keeps their credentials apart", () => {
		expect(
			getConfiguredSocialProviders({
				githubClientId: "github-id",
				githubClientSecret: "github-secret",
				googleClientId: "google-id",
				googleClientSecret: "google-secret",
			})
		).toEqual({
			github: { clientId: "github-id", clientSecret: "github-secret" },
			google: { clientId: "google-id", clientSecret: "google-secret" },
		});
	});

	test("does not enable a provider whose id or secret is blank", () => {
		expect(
			getConfiguredSocialProviders({
				githubClientId: "",
				githubClientSecret: "github-secret",
				googleClientId: "google-id",
				googleClientSecret: "",
			})
		).toEqual({});
	});

	test("returns no providers when no credentials are configured", () => {
		expect(getConfiguredSocialProviders({})).toEqual({});
	});

	test("treats a value of only spaces as not set", () => {
		expect(
			getConfiguredSocialProviders({
				githubClientId: " ",
				githubClientSecret: "github-secret",
			})
		).toEqual({});
	});
});

describe("configuredSocialProviderIds", () => {
	test("lists only the providers the server registers, in a fixed order", () => {
		expect(configuredSocialProviderIds({})).toEqual([]);
		expect(
			configuredSocialProviderIds({
				googleClientId: "google-id",
				googleClientSecret: "google-secret",
				githubClientId: "github-id",
				githubClientSecret: "github-secret",
			})
		).toEqual(["github", "google"]);
		expect(
			configuredSocialProviderIds({ githubClientId: "github-id" })
		).toEqual([]);
	});

	test("every listed id is one the server knows", () => {
		const ids = configuredSocialProviderIds({
			githubClientId: "a",
			githubClientSecret: "b",
			googleClientId: "c",
			googleClientSecret: "d",
		});
		for (const id of ids) {
			expect(SOCIAL_PROVIDER_IDS).toContain(id);
		}
	});
});

describe("socialProviderEnvironment", () => {
	test("reads the four server settings by name", () => {
		expect(
			socialProviderEnvironment({
				GITHUB_CLIENT_ID: "gh-id",
				GITHUB_CLIENT_SECRET: "gh-secret",
				GOOGLE_CLIENT_ID: "g-id",
				GOOGLE_CLIENT_SECRET: "g-secret",
			})
		).toEqual({
			githubClientId: "gh-id",
			githubClientSecret: "gh-secret",
			googleClientId: "g-id",
			googleClientSecret: "g-secret",
		});
	});
});
