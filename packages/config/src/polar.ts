export type PolarServer = "production" | "sandbox";

/**
 * The one switch that picks the Polar server for every Polar client of the
 * API: the Better Auth plugin (portal, plugin checkout, customer link) in
 * packages/auth and the billing routes and webhooks in packages/payments.
 *
 * POLAR_SANDBOX "true" means sandbox and "false" means live Polar, whatever
 * NODE_ENV says. Without a value (or with one the env schema would refuse)
 * a production server talks to live Polar and every other environment to the
 * sandbox, so a development machine never reaches live Polar by accident.
 */
export function polarServer(settings: {
	NODE_ENV?: string;
	POLAR_SANDBOX?: string;
}): PolarServer {
	if (settings.POLAR_SANDBOX === "true") {
		return "sandbox";
	}
	if (settings.POLAR_SANDBOX === "false") {
		return "production";
	}
	return settings.NODE_ENV === "production" ? "production" : "sandbox";
}
