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
});
