/**
 * The advertising plans (the /advertise page, its links and the sponsor
 * checkout) are off until the owner turns them on. One setting turns them
 * on everywhere: NEXT_PUBLIC_ADS_ENABLED=true, in the web build and in the
 * server settings. The server also takes ADS_ENABLED=true.
 *
 * A sponsorship that is already paid keeps running and keeps showing: only
 * the selling is off.
 */
export const ADS_PUBLIC_ENV = "NEXT_PUBLIC_ADS_ENABLED";
export const ADS_SERVER_ENV = "ADS_ENABLED";

/** True only for the exact value "true" or "1"; anything else is off. */
export function adsFlagOn(value: string | undefined): boolean {
	return value === "true" || value === "1";
}

/** The server's view of the switch, read from its settings. */
export function adsEnabled(env: Record<string, string | undefined>): boolean {
	return adsFlagOn(env[ADS_SERVER_ENV]) || adsFlagOn(env[ADS_PUBLIC_ENV]);
}
