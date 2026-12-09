/**
 * Every social sign-in provider this server knows how to register. A sign-in
 * button may only name one of these; whether it is switched on depends on
 * its two settings (see `getConfiguredSocialProviders`).
 */
export const SOCIAL_PROVIDER_IDS = ["github", "google"] as const;

export type SocialProviderId = (typeof SOCIAL_PROVIDER_IDS)[number];

export interface SocialProviderCredentials {
	clientId: string;
	clientSecret: string;
}

export interface SocialProviderEnvironment {
	githubClientId?: string;
	githubClientSecret?: string;
	googleClientId?: string;
	googleClientSecret?: string;
}

/** The server settings the providers are read from, by their names. */
export interface SocialProviderSettings {
	GITHUB_CLIENT_ID?: string;
	GITHUB_CLIENT_SECRET?: string;
	GOOGLE_CLIENT_ID?: string;
	GOOGLE_CLIENT_SECRET?: string;
}

/** Maps the server settings onto the provider credentials. */
export function socialProviderEnvironment(
	settings: SocialProviderSettings
): SocialProviderEnvironment {
	return {
		githubClientId: settings.GITHUB_CLIENT_ID,
		githubClientSecret: settings.GITHUB_CLIENT_SECRET,
		googleClientId: settings.GOOGLE_CLIENT_ID,
		googleClientSecret: settings.GOOGLE_CLIENT_SECRET,
	};
}

function isSet(value: string | undefined): value is string {
	return typeof value === "string" && value.trim() !== "";
}

export function getConfiguredSocialProviders(
	environment: SocialProviderEnvironment
): Partial<Record<SocialProviderId, SocialProviderCredentials>> {
	const providers: Partial<
		Record<SocialProviderId, SocialProviderCredentials>
	> = {};

	if (
		isSet(environment.githubClientId) &&
		isSet(environment.githubClientSecret)
	) {
		providers.github = {
			clientId: environment.githubClientId,
			clientSecret: environment.githubClientSecret,
		};
	}

	if (
		isSet(environment.googleClientId) &&
		isSet(environment.googleClientSecret)
	) {
		providers.google = {
			clientId: environment.googleClientId,
			clientSecret: environment.googleClientSecret,
		};
	}

	return providers;
}

/**
 * The providers the server registers with these settings, in a fixed order.
 * Public: a client shows a sign-in button only for a provider listed here,
 * so a button never leads to "Provider not found".
 */
export function configuredSocialProviderIds(
	environment: SocialProviderEnvironment
): SocialProviderId[] {
	const configured = getConfiguredSocialProviders(environment);
	return SOCIAL_PROVIDER_IDS.filter((id) => configured[id] !== undefined);
}
