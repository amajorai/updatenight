import {
	configuredExtensionOrigins,
	legacyWebOrigins,
	readLegacyWebOriginUntil,
} from "@updatenight/config/security";

export interface TrustedOriginSettings {
	readonly CORS_EXTENSION_ORIGINS?: string;
	readonly CORS_ORIGIN: string;
	readonly LEGACY_WEB_ORIGIN_UNTIL?: string;
	readonly NODE_ENV: string;
}

// The origins the auth server trusts for callback URLs and for the Origin
// header of cookie requests: the web app, the app scheme, the configured
// extensions, the Expo origins in development, and for a short time after the
// move to updatenight.com the old web address (LEGACY_WEB_ORIGIN, see
// packages/config/src/security.ts).
//
// better-auth 1.7.16 takes trustedOrigins as a function of the request
// (@better-auth/core dist/types/init-options.d.mts line 1268). Its handler
// calls it on every request (better-auth dist/auth/base.mjs line 47, through
// dist/context/helpers.mjs lines 78 to 81), so the old address drops out the
// moment its window ends, without a restart. better-auth also calls it once
// at start without a request (dist/context/create-context.mjs line 128) and
// keeps that list for the life of the process for direct auth.api calls, so
// the old address is only ever given when there is a request.
//
// LEGACY_WEB_ORIGIN_UNTIL is read once, here; a refused value logs one
// warning, which never holds the value itself.
export function createTrustedOrigins(
	settings: TrustedOriginSettings
): (request?: Request) => string[] {
	const always = [
		settings.CORS_ORIGIN,
		"updatenight://",
		...configuredExtensionOrigins(settings.CORS_EXTENSION_ORIGINS),
		...(settings.NODE_ENV === "development"
			? [
					"exp://",
					"exp://**",
					"exp://192.168.*.*:*/**",
					"http://localhost:8081",
				]
			: []),
	];
	const legacy = readLegacyWebOriginUntil(
		settings.LEGACY_WEB_ORIGIN_UNTIL,
		Date.now()
	);
	if (legacy.warning) {
		console.warn(`[auth] ${legacy.warning}`);
	}
	return (request) => [
		...always,
		...(request ? legacyWebOrigins(legacy.until, Date.now()) : []),
	];
}
