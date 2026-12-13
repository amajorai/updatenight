import { newsletterPublicEnabled } from "@updatenight/config/newsletter";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { NOT_FOUND_METADATA } from "@/src/lib/site";

/**
 * The web side of the one newsletter switch (packages/config/src/newsletter.ts),
 * for server components, pages and routes only. It reads the environment of
 * the running server when a page is rendered (the root layout is dynamic), so
 * setting or clearing NEWSLETTER_PUBLIC_ENABLED on the host is enough.
 *
 * A client component gets the answer as a prop from the server component
 * that renders it. Read in a browser bundle it would always say off, because
 * the setting is not a NEXT_PUBLIC value.
 */
export function isNewsletterPublic(): boolean {
	return newsletterPublicEnabled(process.env);
}

/** For a newsletter page: a 404 while the newsletter is not public. */
export function requireNewsletterPublic(): void {
	if (!isNewsletterPublic()) {
		notFound();
	}
}

/**
 * The metadata of a newsletter page, or the metadata of a missing page
 * while the newsletter is not public, so neither its title nor its
 * description is served before the page is.
 */
export function newsletterPageMetadata<Args extends unknown[]>(
	build: (...args: Args) => Metadata | Promise<Metadata>
): (...args: Args) => Promise<Metadata> {
	return async (...args) =>
		isNewsletterPublic() ? await build(...args) : NOT_FOUND_METADATA;
}
