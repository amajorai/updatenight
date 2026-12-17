import { Polar } from "@polar-sh/sdk";
import { HTTPClient } from "@polar-sh/sdk/lib/http.js";
import { pinPolarVersion, polarServer } from "@updatenight/config/polar";
import { env } from "@updatenight/env/server";

// POLAR_SANDBOX picks the server, as for the billing routes in
// packages/payments, so both always talk to the same Polar.
export const polarClient = new Polar({
	accessToken: env.POLAR_ACCESS_TOKEN,
	server: polarServer(env),
	httpClient: new HTTPClient().addHook("beforeRequest", pinPolarVersion),
});

/**
 * The client the checkout route of the Polar plugin (`/auth/checkout`) gets.
 * That route sends the id of the signed-in account as externalCustomerId.
 * This client writes the same id as the checkout metadata `userId` and drops
 * any other metadata, so the plan reaches the account that paid even when
 * Polar puts the order on an older customer of the same email. Without an
 * account it starts no checkout. Every other call goes to `client` unchanged.
 */
export function withAccountMetadata(client: Polar): Polar {
	const checkouts = client.checkouts;
	const create: Polar["checkouts"]["create"] = (request, options) => {
		const userId = request.externalCustomerId;
		if (!userId) {
			return Promise.reject(
				new Error("A plan checkout needs a signed-in account.")
			);
		}
		return checkouts.create({ ...request, metadata: { userId } }, options);
	};
	const accountCheckouts = new Proxy(checkouts, {
		get: (target, key) =>
			key === "create" ? create : Reflect.get(target, key),
	});
	return new Proxy(client, {
		get: (target, key) =>
			key === "checkouts" ? accountCheckouts : Reflect.get(target, key),
	});
}
