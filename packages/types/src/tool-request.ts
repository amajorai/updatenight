/**
 * Where a request stands. "pending" waits for an admin; "approved" put an
 * entry in the directory; "rejected" carries the reason the requester sees.
 * "reviewed" is the old closed state from before approve and reject.
 */
export const TOOL_REQUEST_STATUSES = [
	"pending",
	"reviewed",
	"approved",
	"rejected",
] as const;

export type ToolRequestStatus = (typeof TOOL_REQUEST_STATUSES)[number];

/** What a requester can ask to add. */
export const TOOL_REQUEST_KINDS = ["tool", "mcp", "skill"] as const;

export type ToolRequestKind = (typeof TOOL_REQUEST_KINDS)[number];

/** The AI check's advice to the admin. It never decides by itself. */
export const TOOL_REQUEST_AI_VERDICTS = [
	"add",
	"duplicate",
	"spam",
	"not_real",
	"unsure",
] as const;

export type ToolRequestAiVerdict = (typeof TOOL_REQUEST_AI_VERDICTS)[number];

export const TOOL_REQUEST_PRICING = [
	"free",
	"freemium",
	"paid",
	"open-source",
	"unknown",
] as const;

export type ToolRequestPricing = (typeof TOOL_REQUEST_PRICING)[number];

/** The directory entry an approval creates; the AI drafts it, admins edit it. */
export interface ToolRequestDraft {
	categories: string[];
	description: string;
	docsUrl?: string;
	homepageUrl: string;
	kind: ToolRequestKind;
	name: string;
	pricing: ToolRequestPricing;
	repoUrl?: string;
	tagline: string;
	tags: string[];
}

/** A directory entry: the one a request matches, or the one it created. */
export interface ToolRequestMatch {
	entryId: string;
	kind: string;
	name: string;
	slug: string;
}

/**
 * The AI check of one request. "unavailable" means no model answered (not
 * set up, over the daily cap, or an error), so an admin reviews by hand.
 */
export interface ToolRequestAiReview {
	attemptedAt?: string;
	model?: string;
	reason?: string;
	reviewedAt?: string;
	state: "done" | "unavailable";
	verdict?: ToolRequestAiVerdict;
}

/** A tool somebody asked to have added, as the API returns it. */
export interface ToolRequest {
	_id: string;
	aiReview?: ToolRequestAiReview | null;
	createdAt: string;
	decidedAt?: string | null;
	/** When the requester opened the answer on their page. */
	decisionSeenAt?: string | null;
	draft?: ToolRequestDraft | null;
	/** The entry an approval created. */
	entry?: ToolRequestMatch | null;
	kind?: ToolRequestKind;
	/** A directory entry with the same address or name. */
	match?: ToolRequestMatch | null;
	name?: string;
	note?: string;
	ogDescription?: string | null;
	ogImage?: string | null;
	ogTitle?: string | null;
	orgId?: string;
	/**
	 * True once the fast-track review fee is paid. Only the billing webhook
	 * sets it; no request body can.
	 */
	priority?: boolean;
	priorityPaidAt?: string | null;
	/** Why the request was not added. The requester sees it. */
	rejectionReason?: string | null;
	status: ToolRequestStatus;
	updatedAt?: string;
	url: string;
	userId?: string;
}

/** What a user sees of their own tool requests. */
export type OwnToolRequest = Pick<
	ToolRequest,
	| "_id"
	| "createdAt"
	| "decidedAt"
	| "decisionSeenAt"
	| "entry"
	| "kind"
	| "name"
	| "ogTitle"
	| "priority"
	| "priorityPaidAt"
	| "rejectionReason"
	| "status"
	| "url"
>;

/** What the account menu says about the member's own requests. */
export interface OwnToolRequestCount {
	/** Approved or rejected, and not seen yet. */
	decided: number;
	/** Every request they ever sent. */
	total: number;
}
