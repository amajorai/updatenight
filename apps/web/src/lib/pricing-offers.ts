/**
 * Offers the pricing page shows only when they are set up.
 *
 * The web app runs without the server's settings (database, auth secret), so
 * it must never import `@updatenight/env/server`: that module validates those
 * settings when it loads and throws without them, which made /pricing answer
 * 500 in production. Read single optional values straight from the process
 * instead.
 */
type EnvSource = Record<string, string | undefined>;

/** True when the legacy project pack product is configured for this app. */
export function isProjectPackAvailable(
	source: EnvSource = process.env
): boolean {
	return Boolean(source.POLAR_PRODUCT_PROJECT_PACK?.trim());
}
