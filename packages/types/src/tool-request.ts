export const TOOL_REQUEST_STATUSES = ["pending", "reviewed"] as const;

export type ToolRequestStatus = (typeof TOOL_REQUEST_STATUSES)[number];

/** A tool somebody asked to have added, as the API returns it. */
export interface ToolRequest {
	_id: string;
	createdAt: string;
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
	| "ogTitle"
	| "priority"
	| "priorityPaidAt"
	| "status"
	| "url"
>;
