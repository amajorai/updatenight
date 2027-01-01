/** The company that runs Update Night and answers for the legal pages. */
export const OPERATOR = "A Major Pte. Ltd.";
export const OPERATOR_ADDRESS =
	"71 Ayer Rajah Crescent, #02-18, Singapore 139951";
export const LEGAL_EMAIL = "hello@updatenight.com";

/** The day a legal page was last changed and took effect. */
export interface LegalDate {
	iso: string;
	text: string;
}

export const TERMS_UPDATED: LegalDate = {
	iso: "2026-12-15",
	text: "15 December 2026",
};
export const PRIVACY_UPDATED: LegalDate = {
	iso: "2027-01-02",
	text: "2 January 2027",
};

export const TERMS_PATH = "/terms";
export const PRIVACY_PATH = "/privacy";
