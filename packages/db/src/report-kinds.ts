/**
 * What a person can report, why, and where a report stands. Kept apart from
 * the model so the API can validate input without loading mongoose models.
 */
export const REPORT_TARGETS = [
	"post",
	"reply",
	"news",
	"entry",
	"message",
	"todo",
] as const;

/**
 * What POST /reports takes. A direct message is reported through its own
 * route, which checks that the reporter is one of its two people.
 */
export const PUBLIC_REPORT_TARGETS = [
	"post",
	"reply",
	"news",
	"entry",
	"todo",
] as const satisfies readonly (typeof REPORT_TARGETS)[number][];

export const REPORT_REASONS = [
	"spam",
	"harassment",
	"hate",
	"violence",
	"sexual",
	"misleading",
	"self-harm",
	"other",
] as const;

export const REPORT_STATUSES = ["open", "resolved", "dismissed"] as const;

/**
 * Stands where a member's id does on a report filed by the automatic post
 * check. No account has this id. A post held by it is hidden until reviewed.
 */
export const AUTO_CHECK_REPORTER = "auto-check";

export type ReportTarget = (typeof REPORT_TARGETS)[number];
export type ReportReason = (typeof REPORT_REASONS)[number];
export type ReportStatus = (typeof REPORT_STATUSES)[number];
