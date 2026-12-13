import { render } from "@react-email/components";
import type { ComponentProps, ReactElement } from "react";
import { DailyDigestEmail } from "./daily-digest.tsx";
import { WeeklyDigestEmail } from "./weekly-digest.tsx";

// The HTML of one issue, for a sender that does not render React itself
// (the newsletter run in the scraper package builds the props, this file
// turns them into the email).

export type WeeklyDigestInput = ComponentProps<typeof WeeklyDigestEmail>;
export type DailyDigestInput = ComponentProps<typeof DailyDigestEmail>;

/**
 * React 19 adds a <link rel="preload"> to the head for every picture. In an
 * email that only adds bytes, and it would load the open pixel before the
 * message is read, so the links are taken out again.
 */
const IMAGE_PRELOAD_RE = /<link rel="preload" as="image"[^>]*\/?>/g;

/**
 * A component that throws does not stop React's server render: it writes
 * a "switched to client rendering" stub instead. An email has no client,
 * so that stub is an error here and nothing broken is sent.
 */
const CLIENT_FALLBACK_RE = /<template data-msg="([^"]*)"/;

async function renderEmail(element: ReactElement): Promise<string> {
	const html = await render(element);
	const failed = html.match(CLIENT_FALLBACK_RE);
	if (failed) {
		throw new Error(
			`The newsletter template failed to render: ${failed[1]?.slice(0, 300)}`
		);
	}
	return html.replace(IMAGE_PRELOAD_RE, "");
}

export function renderWeeklyDigest(props: WeeklyDigestInput): Promise<string> {
	return renderEmail(<WeeklyDigestEmail {...props} />);
}

export function renderDailyDigest(props: DailyDigestInput): Promise<string> {
	return renderEmail(<DailyDigestEmail {...props} />);
}

export { DIGEST_COPY, sponsoredBy, visitSponsor } from "./copy.ts";
