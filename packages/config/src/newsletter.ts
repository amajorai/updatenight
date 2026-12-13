/**
 * The one switch of every public newsletter surface: the signup fields
 * (footer, home rail, directory spotlight), the footer link, /newsletter,
 * the archive and issue pages, the confirm and settings pages, the newsletter
 * links in the sitemap, robots.txt and llms.txt, and the API routes that take
 * a signup or serve the archive.
 *
 * It stays off until sending works: nobody can sign up for mail that cannot
 * go out. Unsubscribing never depends on it; that page and the one-click
 * endpoint of the mails keep working while it is off.
 *
 * Off unless the value is exactly "true": unset, empty, "1", "yes" and
 * "TRUE" all mean off. It is a server setting, read where a page is rendered
 * or a request is answered. It is never a NEXT_PUBLIC value, so a browser
 * bundle cannot read it (and would read off if it tried).
 */
export const NEWSLETTER_PUBLIC_ENV = "NEWSLETTER_PUBLIC_ENABLED";

export function newsletterPublicEnabled(
	env: Record<string, string | undefined>
): boolean {
	return env[NEWSLETTER_PUBLIC_ENV] === "true";
}

/**
 * Whether a paid plan sells the daily digest. The pricing page
 * (packages/config/src/pricing-tiers.ts) does not, so nothing daily is shown:
 * no daily stat, schedule row, kind filter, cadence choice or "Go daily"
 * block in the weekly mail. Turn it on only together with a plan that sells it.
 */
export const DAILY_DIGEST_SOLD = false;
