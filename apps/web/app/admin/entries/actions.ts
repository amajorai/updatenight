"use server";

import type {
	CatalogEntryKind,
	ComponentPreview,
	EntryBody,
} from "@updatenight/types";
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

export async function fetchAdminEntries(): Promise<EntryRow[]> {
	try {
		return await serverFetch<EntryRow[]>("/api/admin/entries");
	} catch {
		return [];
	}
}

export async function createEntryAction(
	data: EntryInput
): Promise<{ ok: boolean; id?: string; error?: string }> {
	try {
		const result = await serverFetch<{ _id: string }>("/api/admin/entries", {
			method: "POST",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify(toEntryApiInput(data)),
		});
		return { ok: true, id: result._id };
	} catch (err) {
		return {
			ok: false,
			error:
				err instanceof Error ? err.message : "Unknown error creating entry",
		};
	}
}

export async function updateEntryAction(
	id: string,
	data: Partial<EntryInput>
): Promise<{ ok: boolean; error?: string }> {
	try {
		await serverFetch(`/api/admin/entries/${id}`, {
			method: "PATCH",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify(toEntryApiInput(data)),
		});
		return { ok: true };
	} catch (err) {
		return {
			ok: false,
			error:
				err instanceof Error ? err.message : "Unknown error updating entry",
		};
	}
}

export async function archiveEntryAction(
	id: string
): Promise<{ ok: boolean; error?: string }> {
	try {
		await serverFetch(`/api/admin/entries/${id}`, {
			method: "DELETE",
		});
		return { ok: true };
	} catch (err) {
		return {
			ok: false,
			error:
				err instanceof Error ? err.message : "Unknown error archiving entry",
		};
	}
}

export async function publishEntryAction(
	id: string
): Promise<{ ok: boolean; error?: string }> {
	try {
		await serverFetch(`/api/admin/entries/${id}`, {
			method: "PATCH",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify({
				status: "published",
				publishedAt: new Date().toISOString(),
			}),
		});
		return { ok: true };
	} catch (err) {
		return {
			ok: false,
			error:
				err instanceof Error ? err.message : "Unknown error publishing entry",
		};
	}
}

export async function bulkPublishEntriesAction(
	ids: string[]
): Promise<{ ok: boolean; error?: string }> {
	try {
		await serverFetch("/api/admin/entries/bulk-publish", {
			method: "POST",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify({ ids }),
		});
		return { ok: true };
	} catch (err) {
		return {
			ok: false,
			error: err instanceof Error ? err.message : "Bulk publish failed",
		};
	}
}

export async function bulkArchiveEntriesAction(
	ids: string[]
): Promise<{ ok: boolean; error?: string }> {
	try {
		await serverFetch("/api/admin/entries/bulk-archive", {
			method: "POST",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify({ ids }),
		});
		return { ok: true };
	} catch (err) {
		return {
			ok: false,
			error: err instanceof Error ? err.message : "Bulk archive failed",
		};
	}
}

export async function hardDeleteEntryAction(
	id: string
): Promise<{ ok: boolean; error?: string }> {
	try {
		await serverFetch(`/api/admin/entries/${id}/hard`, {
			method: "DELETE",
		});
		return { ok: true };
	} catch (err) {
		return {
			ok: false,
			error:
				err instanceof Error ? err.message : "Unknown error deleting entry",
		};
	}
}

export async function bulkHardDeleteEntriesAction(
	ids: string[]
): Promise<{ ok: boolean; error?: string }> {
	try {
		await serverFetch("/api/admin/entries/bulk-hard-delete", {
			method: "POST",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify({ ids }),
		});
		return { ok: true };
	} catch (err) {
		return {
			ok: false,
			error: err instanceof Error ? err.message : "Bulk delete failed",
		};
	}
}

export async function processEntryAction(
	id: string
): Promise<{ ok: boolean; error?: string }> {
	try {
		await serverFetch(`/api/admin/entries/${id}/process`, {
			method: "POST",
		});
		return { ok: true };
	} catch (err) {
		return {
			ok: false,
			error: err instanceof Error ? err.message : "Process failed",
		};
	}
}

export async function bulkProcessEntriesAction(
	ids: string[]
): Promise<{ ok: boolean; error?: string }> {
	try {
		await serverFetch("/api/admin/entries/bulk-process", {
			method: "POST",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify({ ids }),
		});
		return { ok: true };
	} catch (err) {
		return {
			ok: false,
			error: err instanceof Error ? err.message : "Bulk process failed",
		};
	}
}

export async function fetchEntryUpdateRequestsAction(
	entryId: string
): Promise<UpdateRequestRow[]> {
	try {
		return await serverFetch<UpdateRequestRow[]>(
			`/api/admin/entries/${entryId}/update-requests`
		);
	} catch {
		return [];
	}
}

export async function resolveUpdateRequestAction(
	id: string,
	status: "resolved" | "dismissed"
): Promise<{ ok: boolean; error?: string }> {
	try {
		// id is the update request ID; backend only uses :reqId, :entryId is unused
		await serverFetch(`/api/admin/entries/_/update-requests/${id}`, {
			method: "PATCH",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify({ status }),
		});
		return { ok: true };
	} catch (err) {
		return {
			ok: false,
			error: err instanceof Error ? err.message : "Failed to update request",
		};
	}
}
