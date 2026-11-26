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

export function getConfiguredSocialProviders(
	environment: SocialProviderEnvironment
): {
	github?: SocialProviderCredentials;
	google?: SocialProviderCredentials;
} {
	const providers: {
		github?: SocialProviderCredentials;
		google?: SocialProviderCredentials;
	} = {};

	if (environment.githubClientId && environment.githubClientSecret) {
		providers.github = {
			clientId: environment.githubClientId,
			clientSecret: environment.githubClientSecret,
		};
	}

	if (environment.googleClientId && environment.googleClientSecret) {
		providers.google = {
			clientId: environment.googleClientId,
			clientSecret: environment.googleClientSecret,
		};
	}

	return providers;
}
