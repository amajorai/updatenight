import type {
	ToolRequestAiVerdict,
	ToolRequestDraft,
	ToolRequestKind,
	ToolRequestPricing,
	ToolRequestStatus,
} from "@updatenight/types/tool-request";

// Labels and pure helpers of the admin queue of directory requests.

export const KIND_LABELS: Record<ToolRequestKind, string> = {
	tool: "Tool",
	mcp: "MCP server",
	skill: "Agent skill",
};

export const PRICING_LABELS: Record<ToolRequestPricing, string> = {
	free: "Free",
	freemium: "Freemium",
	paid: "Paid",
	"open-source": "Open source",
	unknown: "Unknown",
};

export const STATUS_LABELS: Record<ToolRequestStatus, string> = {
	pending: "Waiting",
	reviewed: "Reviewed",
	approved: "Approved",
	rejected: "Rejected",
};

export const VERDICT_LABELS: Record<ToolRequestAiVerdict, string> = {
	add: "Add",
	duplicate: "Duplicate",
	spam: "Spam",
	not_real: "Not a real product",
	unsure: "Unsure",
};

export const VERDICT_CLASSES: Record<ToolRequestAiVerdict, string> = {
	add: "bg-emerald-500/15 text-emerald-500",
	duplicate: "bg-sky-500/15 text-sky-500",
	spam: "bg-red-500/15 text-red-500",
	not_real: "bg-amber-500/15 text-amber-500",
	unsure: "bg-foreground/10 text-muted-foreground",
};

/** Label of a request that has no AI verdict yet. */
export const NOT_REVIEWED = "Not reviewed";

/** The AI part of a row, as the API returns it. */
export interface AiReviewLike {
	reason?: string;
	state: "done" | "unavailable";
	verdict?: ToolRequestAiVerdict;
}

/** What the AI column shows: the verdict, or that no check ran. */
export function verdictLabel(review: AiReviewLike | null | undefined): string {
	if (review?.state === "done" && review.verdict) {
		return VERDICT_LABELS[review.verdict];
	}
	return NOT_REVIEWED;
}

/** What the review dialog's AI box says: the model's reason, or why none. */
export function aiCheckText(review: AiReviewLike | null | undefined): string {
	if (review?.reason) {
		return review.reason;
	}
	return review?.state === "unavailable"
		? "The AI check could not run. Review this one by hand."
		: "The AI check has not run yet. It starts when a request comes in.";
}

/** "a, b , ,c" as ["a", "b", "c"], each once, at most `max`. */
export function splitList(value: string, max: number): string[] {
	const seen = new Set<string>();
	for (const part of value.split(",")) {
		const item = part.trim();
		if (item) {
			seen.add(item);
		}
	}
	return [...seen].slice(0, max);
}

/** The draft's fields as the review form edits them. */
export interface DraftForm {
	categories: string;
	description: string;
	docsUrl: string;
	homepageUrl: string;
	kind: ToolRequestKind;
	name: string;
	pricing: ToolRequestPricing;
	repoUrl: string;
	tagline: string;
	tags: string;
}

export function draftForm(draft: ToolRequestDraft): DraftForm {
	return {
		kind: draft.kind,
		name: draft.name,
		tagline: draft.tagline,
		description: draft.description,
		homepageUrl: draft.homepageUrl,
		repoUrl: draft.repoUrl ?? "",
		docsUrl: draft.docsUrl ?? "",
		categories: draft.categories.join(", "),
		tags: draft.tags.join(", "),
		pricing: draft.pricing,
	};
}

const CATEGORY_MAX = 5;
const WEB_PROTOCOL = /^https?:$/;
const TAG_MAX = 10;

/** The form back as a draft the API takes. Empty links are left out. */
export function formDraft(form: DraftForm): ToolRequestDraft {
	const repoUrl = form.repoUrl.trim();
	const docsUrl = form.docsUrl.trim();
	return {
		kind: form.kind,
		name: form.name.trim(),
		tagline: form.tagline.trim(),
		description: form.description.trim(),
		homepageUrl: form.homepageUrl.trim(),
		...(repoUrl ? { repoUrl } : {}),
		...(docsUrl ? { docsUrl } : {}),
		categories: splitList(form.categories, CATEGORY_MAX),
		tags: splitList(form.tags, TAG_MAX),
		pricing: form.pricing,
	};
}

/** Why the form cannot be approved yet, or null when it can. */
export function draftProblem(form: DraftForm): string | null {
	if (!form.name.trim()) {
		return "Add a name.";
	}
	if (!form.tagline.trim()) {
		return "Add a tagline.";
	}
	const link = form.homepageUrl.trim();
	if (!(URL.canParse(link) && WEB_PROTOCOL.test(new URL(link).protocol))) {
		return "The homepage must be an http or https address.";
	}
	return null;
}

/** The chosen requests that still wait; the others keep their decision. */
export function waitingIds(
	rows: readonly { _id: string; status: string }[],
	chosen: readonly string[]
): string[] {
	return rows
		.filter((row) => row.status === "pending" && chosen.includes(row._id))
		.map((row) => row._id);
}

/** The request the queue offers next: the first waiting one after `afterId`. */
export function nextWaiting<T extends { _id: string; status: string }>(
	rows: readonly T[],
	afterId?: string | null
): T | null {
	const waiting = rows.filter((row) => row.status === "pending");
	const at = afterId ? waiting.findIndex((row) => row._id === afterId) : -1;
	const next = waiting[at + 1] ?? waiting[0];
	return next && next._id !== afterId ? next : null;
}
