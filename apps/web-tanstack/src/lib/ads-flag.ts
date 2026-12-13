import { adsFlagOn } from "@updatenight/config/ads";

/**
 * The advertising plans are on unless VITE_ADS_ENABLED is "false", "0" or "off".
 * While off, /advertise sends visitors to the home page and the user menu
 * does not offer it. Same switch as NEXT_PUBLIC_ADS_ENABLED in apps/web.
 */
export const ADS_ENABLED = adsFlagOn(import.meta.env.VITE_ADS_ENABLED);
