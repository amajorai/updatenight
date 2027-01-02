"use server";

import type {
	CatalogEntryKind,
	ComponentPreview,
	EntryBody,
} from "@updatenight/types";
import { problemText } from "@/src/lib/api-error";
import {
	type ActionResult,
	fetchListOrEmpty,
	runAction,
	runActionWith,
	sendJson,
} from "@/src/lib/server-action";
import { serverFetch } from "@/src/lib/server-api";

const KEY_FEATURE_SEPARATOR = /\r?\n/;

export interface EntryInput {
	bodyGettingStarted: string;
	bodyKeyFeatures: string;
	bodyLimitations: string;
	bodyOverview: string;
	bodyUseCases: string;
	categories: string;
	componentPreview?: ComponentPreview;
	componentSlug?: string;
	description: string;
	docsUrl: string;
	featured: boolean;
	homepageUrl: string;
	installSnippet: string;
	kind: CatalogEntryKind;
	name: string;
	parentLibraryId?: string;
	pricing: "free" | "freemium" | "paid" | "open-source" | "unknown";
	repoUrl: string;
	slug: string;
	status: "draft" | "published" | "archived";
	tagline: string;
	tags: string;
}

export interface EntryRow {
	_id: string;
	aiModel?: string | null;
	aiProcessed: boolean | "processing";
	aiProcessedAt?: string | null;
	body?: {
		overview?: string;
		useCases?: string;
		keyFeatures?: string[];
		limitations?: string;
		gettingStarted?: string;
	} | null;
	brandId?: { _id: string; name: string; slug: string } | string | null;
	categories: string[];
	componentLibrarySlug?: string;
	componentPreview?: ComponentPreview;
	componentSlug?: string;
	createdAt: string;
	description: string;
	docsUrl: string;
	featured: boolean;
	homepageUrl: string;
	installSnippet: string;
	kind: string;
	name: string;
	ogImage?: string;
	parentLibraryId?: string;
	pendingRequests: number;
	pricing: string;
	publishedAt: string | undefined;
	repoUrl: string;
	screenshots?: string[];
	slug: string;
	source?: { kind?: string; ref?: string } | null;
	sponsored?: boolean;
	status: string;
	tagline: string;
	tags: string[];
	updatedAt?: string;
	viewCount?: number;
}

export interface UpdateRequestRow {
	_id: string;
	comment?: string;
	createdAt: string;
	reasons: string[];
	status: string;
}

type EntryApiInput = Omit<
	Partial<EntryInput>,
	| "bodyGettingStarted"
	| "bodyKeyFeatures"
	| "bodyLimitations"
	| "bodyOverview"
	| "bodyUseCases"
	| "categories"
	| "tags"
> & {
	body?: Partial<EntryBody>;
	categories?: string[];
	tags?: string[];
};

function splitCommaSeparatedValues(value: string): string[] {
	return value
		.split(",")
		.map((item) => item.trim())
		.filter(Boolean);
}

function toEntryApiInput(input: Partial<EntryInput>): EntryApiInput {
	const {
		bodyGettingStarted,
		bodyKeyFeatures,
		bodyLimitations,
		bodyOverview,
		bodyUseCases,
		categories,
		tags,
		...fields
	} = input;
	const result: EntryApiInput = { ...fields };

	if (categories !== undefined) {
		result.categories = splitCommaSeparatedValues(categories);
	}
	if (tags !== undefined) {
		result.tags = splitCommaSeparatedValues(tags);
	}

	const body: Partial<EntryBody> = {};
	if (bodyGettingStarted !== undefined) {
		body.gettingStarted = bodyGettingStarted;
	}
	if (bodyKeyFeatures !== undefined) {
		body.keyFeatures = bodyKeyFeatures
			.split(KEY_FEATURE_SEPARATOR)
			.map((item) => item.trim())
			.filter(Boolean);
	}
	if (bodyLimitations !== undefined) {
		body.limitations = bodyLimitations;
	}
	if (bodyOverview !== undefined) {
		body.overview = bodyOverview;
	}
	if (bodyUseCases !== undefined) {
		body.useCases = bodyUseCases;
	}
	if (Object.keys(body).length > 0) {
		result.body = body;
	}

	return result;
}

export async function fetchAdminEntries(search?: string): Promise<EntryRow[]> {
	return await fetchListOrEmpty<EntryRow>(
		`/api/admin/entries${search ? `?q=${encodeURIComponent(search)}` : ""}`
	);
}

export async function createEntryAction(
	data: EntryInput
): Promise<ActionResult & { id?: string }> {
	return await runActionWith(
		"Unknown error creating entry",
		async () => {
			const result = await sendJson<{ _id: string }>(
				"/api/admin/entries",
				"POST",
				toEntryApiInput(data)
			);
			return { id: result._id };
		},
		problemText
	);
}

export async function updateEntryAction(
	id: string,
	data: Partial<EntryInput>
): Promise<ActionResult> {
	return await runAction(
		"The entry was not saved. Check what you typed, then try again.",
		() => sendJson(`/api/admin/entries/${id}`, "PATCH", toEntryApiInput(data)),
		problemText
	);
}

export async function archiveEntryAction(id: string): Promise<ActionResult> {
	return await runAction("Unknown error archiving entry", () =>
		serverFetch(`/api/admin/entries/${id}`, { method: "DELETE" })
	);
}

export async function publishEntryAction(id: string): Promise<ActionResult> {
	return await runAction(
		"Unknown error publishing entry",
		() =>
			sendJson(`/api/admin/entries/${id}`, "PATCH", { status: "published" }),
		problemText
	);
}

export async function bulkPublishEntriesAction(
	ids: string[]
): Promise<ActionResult> {
	return await runAction(
		"Bulk publish failed",
		() => sendJson("/api/admin/entries/bulk-publish", "POST", { ids }),
		problemText
	);
}

export async function bulkArchiveEntriesAction(
	ids: string[]
): Promise<ActionResult> {
	return await runAction("Bulk archive failed", () =>
		sendJson("/api/admin/entries/bulk-archive", "POST", { ids })
	);
}

export async function hardDeleteEntryAction(id: string): Promise<ActionResult> {
	return await runAction(
		"Unknown error deleting entry",
		() => serverFetch(`/api/admin/entries/${id}/hard`, { method: "DELETE" }),
		problemText
	);
}

export async function bulkHardDeleteEntriesAction(
	ids: string[]
): Promise<ActionResult> {
	return await runAction(
		"Bulk delete failed",
		() => sendJson("/api/admin/entries/bulk-hard-delete", "POST", { ids }),
		problemText
	);
}

export async function processEntryAction(id: string): Promise<ActionResult> {
	return await runAction("Process failed", () =>
		serverFetch(`/api/admin/entries/${id}/process`, { method: "POST" })
	);
}

export async function bulkProcessEntriesAction(
	ids: string[]
): Promise<ActionResult> {
	return await runAction("Bulk process failed", () =>
		sendJson("/api/admin/entries/bulk-process", "POST", { ids })
	);
}

export async function fetchEntryUpdateRequestsAction(
	entryId: string
): Promise<UpdateRequestRow[]> {
	return await fetchListOrEmpty<UpdateRequestRow>(
		`/api/admin/entries/${entryId}/update-requests`
	);
}

export async function resolveUpdateRequestAction(
	id: string,
	status: "resolved" | "dismissed"
): Promise<ActionResult> {
	// id is the update request ID; backend only uses :reqId, :entryId is unused
	return await runAction("Failed to update request", () =>
		sendJson(`/api/admin/entries/_/update-requests/${id}`, "PATCH", {
			status,
		})
	);
}
