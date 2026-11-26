export const UPDATE_REQUEST_REASONS = [
	"outdated-info",
	"wrong-pricing",
	"broken-links",
	"missing-features",
	"incorrect-description",
	"other",
] as const;

export type UpdateRequestReason = (typeof UPDATE_REQUEST_REASONS)[number];
