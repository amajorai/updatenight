import {
	TOOL_REQUEST_KINDS,
	TOOL_REQUEST_PRICING,
	type ToolRequestDraft,
	type ToolRequestKind,
	type ToolRequestStatus,
} from "@updatenight/types/tool-request";
import { z } from "zod";
import { slugify } from "./tool-request-dedupe.ts";

// The life of a directory request: it waits ("pending"), then an admin
// approves it (an entry goes live) or rejects it with a reason. Both can be
// undone, which puts it back in the queue (and archives the entry an
// approval made). Pure rules here; the routes apply them.

export const NAME_MAX = 80;
export const TAGLINE_MAX = 140;
export const DESCRIPTION_MAX = 1000;
export const REASON_MIN = 3;
export const REASON_MAX = 300;
const CATEGORY_MAX = 5;
const TAG_MAX = 10;
const DASHES = /\s*[–—]\s*/g;
const SPACES = /\s+/g;

/** One line of plain text: no em or en dashes, single spaces, clipped. */
export function cleanText(value: unknown, max: number): string {
	if (typeof value !== "string") {
		return "";
	}
	const text = value.replace(DASHES, ", ").replace(SPACES, " ").trim();
	return text.length > max ? `${text.slice(0, max - 1).trimEnd()}…` : text;
}

/** An http(s) address, or undefined. */
export function webLink(value: unknown): string | undefined {
	if (typeof value !== "string" || !URL.canParse(value.trim())) {
		return;
	}
	const url = new URL(value.trim());
	return url.protocol === "http:" || url.protocol === "https:"
		? url.toString()
		: undefined;
}

const optionalLink = z
	.string()
	.trim()
	.max(2048)
	.optional()
	.transform((value, ctx) => {
		if (!value) {
			return;
		}
		const link = webLink(value);
		if (!link) {
			ctx.addIssue({ code: "custom", message: "Links must use HTTP or HTTPS" });
			return z.NEVER;
		}
		return link;
	});

/** An admin's edit of the entry an approval will create. */
export const draftInput = z.object({
	kind: z.enum(TOOL_REQUEST_KINDS),
	name: z.string().trim().min(1).max(NAME_MAX),
	tagline: z.string().trim().min(1).max(TAGLINE_MAX),
	description: z.string().trim().max(DESCRIPTION_MAX).default(""),
	homepageUrl: z
		.string()
		.trim()
		.max(2048)
		.refine((value) => webLink(value) !== undefined, {
			message: "Links must use HTTP or HTTPS",
		}),
	repoUrl: optionalLink,
	docsUrl: optionalLink,
	categories: z
		.array(z.string().trim().min(1).max(60))
		.max(CATEGORY_MAX)
		.default([]),
	tags: z.array(z.string().trim().min(1).max(40)).max(TAG_MAX).default([]),
	pricing: z.enum(TOOL_REQUEST_PRICING).default("unknown"),
});

export const rejectInput = z.object({
	reason: z.string().trim().min(REASON_MIN).max(REASON_MAX),
});

const WWW = /^www\./;

function hostOf(url: string): string {
	return URL.canParse(url) ? new URL(url).hostname.replace(WWW, "") : url;
}

/**
 * The first draft, from what the requester typed and the page's preview,
 * so an admin can approve even when the AI check never ran.
 */
export function requestDraft(request: {
	kind?: ToolRequestKind | null;
	name?: string | null;
	ogDescription?: string | null;
	ogTitle?: string | null;
	url: string;
}): ToolRequestDraft {
	const name =
		cleanText(request.name, NAME_MAX) ||
		cleanText(request.ogTitle, NAME_MAX) ||
		hostOf(request.url);
	const about = cleanText(request.ogDescription, DESCRIPTION_MAX);
	return {
		kind: request.kind ?? "tool",
		name,
		tagline: cleanText(about, TAGLINE_MAX),
		description: about,
		homepageUrl: request.url,
		categories: [],
		tags: [],
		pricing: "unknown",
	};
}

export type QueueAction = "approve" | "edit" | "reject" | "reopen";

/** Requests an admin can still decide. "reviewed" is the old closed state. */
const OPEN: readonly ToolRequestStatus[] = ["pending", "reviewed"];
const DECIDED: readonly ToolRequestStatus[] = ["approved", "rejected"];

export type Transition =
	| { ok: true; to: ToolRequestStatus }
	| { error: string; ok: false };

/** Where an action takes a request in `status`, or why it cannot. */
export function transition(
	status: ToolRequestStatus,
	action: QueueAction
): Transition {
	if (action === "reopen") {
		return DECIDED.includes(status)
			? { ok: true, to: "pending" }
			: { ok: false, error: "This request has not been decided." };
	}
	if (!OPEN.includes(status)) {
		return {
			ok: false,
			error:
				status === "approved"
					? "This request was already approved."
					: "This request was already rejected.",
		};
	}
	if (action === "approve") {
		return { ok: true, to: "approved" };
	}
	if (action === "reject") {
		return { ok: true, to: "rejected" };
	}
	return { ok: true, to: "pending" };
}

/** `base`, else `base-2`, `base-3`... the first slug not in `taken`. */
export function uniqueSlug(base: string, taken: ReadonlySet<string>): string {
	const root = slugify(base) || "entry";
	if (!taken.has(root)) {
		return root;
	}
	let n = 2;
	while (taken.has(`${root}-${n}`)) {
		n++;
	}
	return `${root}-${n}`;
}

/** The directory entry an approval creates: published at once. */
export function approvalEntry(
	draft: ToolRequestDraft,
	request: { id: string; ogImage?: string | null },
	slug: string,
	now: Date
) {
	return {
		kind: draft.kind,
		slug,
		name: draft.name,
		tagline: draft.tagline,
		description: draft.description,
		homepageUrl: draft.homepageUrl,
		...(draft.repoUrl ? { repoUrl: draft.repoUrl } : {}),
		...(draft.docsUrl ? { docsUrl: draft.docsUrl } : {}),
		categories: draft.categories,
		tags: draft.tags,
		pricing: draft.pricing,
		...(webLink(request.ogImage) ? { ogImage: request.ogImage } : {}),
		status: "published" as const,
		publishedAt: now,
		source: { kind: "manual" as const, ref: `tool-request:${request.id}` },
	};
}
