const REDIRECT_VALIDATION_ORIGIN = "https://updatenight.invalid";

export function getSafeRedirectPath(
	redirect: string | null | undefined,
	fallback = "/dashboard"
): string {
	if (!redirect?.startsWith("/") || redirect.startsWith("//")) {
		return fallback;
	}

	try {
		const url = new URL(redirect, REDIRECT_VALIDATION_ORIGIN);
		if (url.origin !== REDIRECT_VALIDATION_ORIGIN) {
			return fallback;
		}

		return `${url.pathname}${url.search}${url.hash}`;
	} catch {
		return fallback;
	}
}
