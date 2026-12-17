import { Polar } from "@polar-sh/sdk";
import { HTTPClient } from "@polar-sh/sdk/lib/http.js";
import { pinPolarVersion, polarServer } from "@updatenight/config/polar";
import { env } from "@updatenight/env/server";
import { CheckoutNotConfiguredError } from "./checkout-errors.ts";

// A setting from the environment, or null when it is missing or blank.
export function setting(key: string): string | null {
	const value = process.env[key]?.trim();
	return value ? value : null;
}

// Without an access token no request is sent to Polar at all.
export function getClient(): Polar {
	const accessToken = env.POLAR_ACCESS_TOKEN?.trim();
	if (!accessToken) {
		throw new CheckoutNotConfiguredError("Payments are not configured.");
	}
	// POLAR_SANDBOX picks the server, as for the Better Auth plugin in
	// packages/auth, so both always talk to the same Polar.
	return new Polar({
		accessToken,
		server: polarServer(env),
		httpClient: new HTTPClient().addHook("beforeRequest", pinPolarVersion),
	});
}
