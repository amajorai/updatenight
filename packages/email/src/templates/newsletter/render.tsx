import type { ComponentProps } from "react";
import { renderHtml as renderEmail } from "../../render.ts";
import { DailyDigestEmail } from "./daily-digest.tsx";
import { WeeklyDigestEmail } from "./weekly-digest.tsx";

// The HTML of one issue, for a sender that does not render React itself
// (the newsletter run in the scraper package builds the props, this file
// turns them into the email).

export type WeeklyDigestInput = ComponentProps<typeof WeeklyDigestEmail>;
export type DailyDigestInput = ComponentProps<typeof DailyDigestEmail>;

export function renderWeeklyDigest(props: WeeklyDigestInput): Promise<string> {
	return renderEmail(<WeeklyDigestEmail {...props} />);
}

export function renderDailyDigest(props: DailyDigestInput): Promise<string> {
	return renderEmail(<DailyDigestEmail {...props} />);
}

export { DIGEST_COPY, sponsoredBy, visitSponsor } from "./copy.ts";
