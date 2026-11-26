const EXTENSION_ORIGIN =
	/^(?:chrome-extension:\/\/[a-p]{32}|moz-extension:\/\/[a-f\d]{8}(?:-[a-f\d]{4}){3}-[a-f\d]{12})$/i;

export function configuredExtensionOrigins(
	value: string | undefined
): string[] {
	return (value ?? "")
		.split(",")
		.map((origin) => origin.trim())
		.filter((origin) => EXTENSION_ORIGIN.test(origin));
}

export function safeRedirect(value: string | undefined): string {
	if (
		!value?.startsWith("/") ||
		value.startsWith("//") ||
		Array.from(value).some((character) => {
			const code = character.charCodeAt(0);
			return code === 92 || code <= 31 || code === 127;
		})
	) {
		return "/dashboard";
	}
	return value;
}

// The origin of an http or https URL, or null for anything else. Other
// schemes (blob, file, data, extension) never count as a web origin here.
function webOrigin(value: string | undefined): string | null {
	if (!value) {
		return null;
	}
	try {
		const url = new URL(value);
		return url.protocol === "https:" || url.protocol === "http:"
			? url.origin
			: null;
	} catch {
		return null;
	}
}

export function trustedMutation(
	headers: Headers,
	requestUrl: string,
	allowedOrigins: string[]
): boolean {
	if (!headers.has("cookie")) {
		return true;
	}
	const origin = headers.get("origin");
	if (!origin || origin === "null") {
		return false;
	}
	// Extension origins have no web origin, so they are compared as the exact
	// header text. Every other value is compared by its parsed web origin.
	const candidate = EXTENSION_ORIGIN.test(origin) ? origin : webOrigin(origin);
	if (!candidate) {
		return false;
	}
	const requestOrigin = webOrigin(requestUrl);
	return (
		candidate === requestOrigin ||
		allowedOrigins.some((allowed) => allowed !== "" && allowed === candidate)
	);
}

// The index signature lets callers pass `process.env` as it is.
export interface ApiMutationOriginSettings {
	readonly BETTER_AUTH_URL?: string;
	readonly CORS_EXTENSION_ORIGINS?: string;
	readonly CORS_ORIGIN?: string;
	readonly [name: string]: string | undefined;
}

// The one allow list for cookie-authenticated mutations on the API host: the
// web app (CORS_ORIGIN), the public API origin (BETTER_AUTH_URL) and the
// configured extension origins. Behind a TLS-terminating proxy the request URL
// is reported as http, so the public https API origin has to come from
// configuration. Nothing here reads X-Forwarded-Proto, X-Forwarded-Host or
// Host, because the client controls those.
export function apiMutationOrigins(
	settings: ApiMutationOriginSettings
): string[] {
	const origins = [
		webOrigin(settings.CORS_ORIGIN),
		webOrigin(settings.BETTER_AUTH_URL),
	].filter((origin): origin is string => origin !== null);
	return [
		...new Set([
			...origins,
			...configuredExtensionOrigins(settings.CORS_EXTENSION_ORIGINS),
		]),
	];
}

// Exact origin match only: the request's own origin or one from the allow
// list above. No prefix, suffix or wildcard matching.
export function trustedApiMutation(
	headers: Headers,
	requestUrl: string,
	settings: ApiMutationOriginSettings
): boolean {
	return trustedMutation(headers, requestUrl, apiMutationOrigins(settings));
}
