import { adsFlagOn } from "@updatenight/config/ads";

/**
 * The advertising plans show only when NEXT_PUBLIC_ADS_ENABLED is "true" or
 * "1" at build time; otherwise the advertise page is a 404 and its links and
 * the "Advertise on Update Night" card are gone. A paid sponsor still shows.
 * Next only inlines a literal process.env.NEXT_PUBLIC_* read, so it stays here.
 */
export const ADS_ENABLED = adsFlagOn(process.env.NEXT_PUBLIC_ADS_ENABLED);
