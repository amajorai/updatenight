const REDIRECT_VALIDATION_ORIGIN = "https://updatenight.invalid";

export function getSafeRedirectPath(
	redirect: string | null | undefined,
	fallback = "/"
): string {
	if (!redirect?.startsWith("/") || redirect.startsWith("//")) {
		return fallback;
	}

	try {
		const url = new URL(redirect, REDIRECT_VALIDATION_ORIGIN);
		// "/a/..//host" is on this origin, but its path reads "//host" once the
		// dots are resolved, which leads to that host.
		if (
			url.origin !== REDIRECT_VALIDATION_ORIGIN ||
			url.pathname.startsWith("//")
		) {
			return fallback;
		}

		return `${url.pathname}${url.search}${url.hash}`;
	} catch {
		return fallback;
	}
}
