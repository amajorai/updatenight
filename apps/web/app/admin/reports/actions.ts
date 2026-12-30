"use server";

import {
	type ActionResult,
	fetchListOrEmpty,
	runActionWith,
	sendJson,
} from "@/src/lib/server-action";

export type ReportStatus = "open" | "resolved" | "dismissed";
export type ReportTargetType =
	| "post"
	| "reply"
	| "news"
	| "entry"
	| "message"
	| "todo";
export type ReportAction = "dismiss" | "resolve" | "hide";

/** What the API shows of a reported target; null when it is gone. */
export interface ReportPreview {
	authorHandle?: string;
	authorName?: string;
	body?: string;
	componentSlug?: string;
	/** The few messages before a reported direct message, oldest first. */
	context?: { body: string; byAuthor: boolean }[];
	/** A post or reply its author deleted while replies hang from it. */
	deleted?: boolean;
	kind?: string;
	name?: string;
	/** The reported post is a reply. */
	reply?: boolean;
	slug?: string;
	sourceUrl?: string;
	status?: string;
	title?: string;
}

/** The reports of one target, as GET /admin/reports groups them. */
export interface ReportGroupRow {
	count: number;
	firstReportedAt: string;
	/** The automatic check hid this post until somebody has read it. */
	held?: boolean;
	lastReportedAt: string;
	notes: { at: string; note: string; reason: string }[];
	postId: string | null;
	preview: ReportPreview | null;
	reasons: Record<string, number>;
	status: ReportStatus;
	targetId: string;
	targetType: ReportTargetType;
}

export async function fetchReportsAction(
	status: ReportStatus = "open"
): Promise<ReportGroupRow[]> {
	return await fetchListOrEmpty<ReportGroupRow>(
		`/api/admin/reports?status=${status}`
	);
}

export async function resolveReportAction(
	targetType: ReportTargetType,
	targetId: string,
	action: ReportAction
): Promise<ActionResult & { hidden?: boolean }> {
	return await runActionWith("Update failed.", () =>
		sendJson<{ hidden: boolean }>("/api/admin/reports/resolve", "POST", {
			targetType,
			targetId,
			action,
		})
	);
}
