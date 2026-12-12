/**
 * The advertising plans (the /advertise page, its links and the sponsor
 * checkout) are on unless the owner turns them off. One setting turns them
 * off everywhere: NEXT_PUBLIC_ADS_ENABLED=false, in the web build and in the
 * server settings. The server also takes ADS_ENABLED=false, which wins when
 * both are set.
 *
 * A sponsorship that is already paid keeps running and keeps showing: only
 * the selling stops.
 */
export const ADS_PUBLIC_ENV = "NEXT_PUBLIC_ADS_ENABLED";
export const ADS_SERVER_ENV = "ADS_ENABLED";

const OFF_VALUES = new Set(["false", "0", "off"]);

/** On unless the value is "false", "0" or "off". Unset or blank is on. */
export function adsFlagOn(value: string | undefined): boolean {
	return !OFF_VALUES.has(value?.trim().toLowerCase() ?? "");
}

/** The server's view of the switch, read from its settings. */
export function adsEnabled(env: Record<string, string | undefined>): boolean {
	const server = env[ADS_SERVER_ENV]?.trim();
	return adsFlagOn(server ? server : env[ADS_PUBLIC_ENV]);
}
