import { adsFlagOn } from "@updatenight/config/ads";

/**
 * The advertising plans show only when NEXT_PUBLIC_ADS_ENABLED is "true" or
 * "1" at build time. Off, the whole feature goes as one: /advertise sends the
 * visitor to the home page, and the user menu, footer, sitemap, offline list,
 * home sponsor card and the makers part of the pricing docs no longer offer
 * it. A sponsor that already paid still shows, without a link to the plans.
 * Next only inlines a literal process.env.NEXT_PUBLIC_* read, so it stays here.
 */
export const ADS_ENABLED = adsFlagOn(process.env.NEXT_PUBLIC_ADS_ENABLED);
