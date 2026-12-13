/**
 * When each segment may send (TARGETING section 1, CEO 9 Dec). A segment
 * sends only from its start time, only while the feature it mentions is
 * live (its flag in the admin view), and S only with Security's sign-off.
 */
import { sgtAt } from "./time.ts";
import type { OutreachState, Segment } from "./types.ts";

/** Earliest first send per segment, SGT. */
export const SEGMENT_STARTS: Record<Segment, Date> = {
	P1: sgtAt("2026-12-14", 10),
	P2: sgtAt("2026-12-14", 10),
	S: sgtAt("2027-01-04", 10),
	L: sgtAt("2027-01-04", 10),
	F: sgtAt("2027-01-04", 10),
	J: sgtAt("2027-01-11", 10),
};

/** What each segment's emails mention, shown next to its flag. */
export const SEGMENT_NEEDS: Record<Segment, string> = {
	P1: "Entry pages and publisher claim",
	P2: "Category pages",
	S: "The /security advisory pages, plus Security's sign-off on the matcher",
	L: "Launchpad",
	F: "Update Night Builders",
	J: "The job board, with real companies posted",
};

/** Feature flags as they start: P1 and P2 mention pages that are live. */
export const DEFAULT_SEGMENT_LIVE: Record<Segment, boolean> = {
	P1: true,
	P2: true,
	S: false,
	L: false,
	F: false,
	J: false,
};

export type SegmentBlock =
	| "before-start"
	| "feature-off"
	| "security-signoff-missing";

/** Why a segment may not send now, or null when it may. */
export function segmentBlock(
	segment: Segment,
	now: Date,
	state: Pick<OutreachState, "securitySignoff" | "segmentLive">
): SegmentBlock | null {
	if (now.getTime() < SEGMENT_STARTS[segment].getTime()) {
		return "before-start";
	}
	if (!state.segmentLive[segment]) {
		return "feature-off";
	}
	if (segment === "S" && !state.securitySignoff) {
		return "security-signoff-missing";
	}
	return null;
}
