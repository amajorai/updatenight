import type { ComponentPreview } from "@updatenight/types";
import { CATALOG_ENTRY_KINDS, COMPONENT_DEMO_IDS } from "@updatenight/types";
import type { EntryInput, EntryRow } from "./actions";

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

export function slugify(text: string): string {
	return text
		.toLowerCase()
		.replace(/[^a-z0-9]+/g, "-")
		.replace(/^-+|-+$/g, "");
}

export const EMPTY_FORM: EntryInput = {
	kind: "tool",
	name: "",
	slug: "",
	tagline: "",
	description: "",
	homepageUrl: "",
	repoUrl: "",
	docsUrl: "",
	installSnippet: "",
	categories: "",
	tags: "",
	pricing: "unknown",
	featured: false,
	status: "draft",
	bodyOverview: "",
	bodyUseCases: "",
	bodyKeyFeatures: "",
	bodyLimitations: "",
	bodyGettingStarted: "",
};

export function entryToFormValues(entry: EntryRow): EntryInput {
	const kind = CATALOG_ENTRY_KINDS.find((value) => value === entry.kind);
	if (!kind) {
		throw new Error(`Unsupported entry kind: ${entry.kind}`);
	}
	return {
		kind,
		name: entry.name,
		slug:
			entry.kind === "component"
				? (entry.componentSlug ?? entry.slug)
				: entry.slug,
		tagline: entry.tagline,
		description: entry.description,
		homepageUrl: entry.homepageUrl,
		repoUrl: entry.repoUrl,
		docsUrl: entry.docsUrl,
		installSnippet: entry.installSnippet,
		categories: entry.categories.join(", "),
		tags: entry.tags.join(", "),
		pricing: entry.pricing as EntryInput["pricing"],
		featured: entry.featured,
		status: entry.status as EntryInput["status"],
		bodyOverview: entry.body?.overview ?? "",
		bodyUseCases: entry.body?.useCases ?? "",
		bodyKeyFeatures: (entry.body?.keyFeatures ?? []).join("\n"),
		bodyLimitations: entry.body?.limitations ?? "",
		bodyGettingStarted: entry.body?.gettingStarted ?? "",
		parentLibraryId: entry.parentLibraryId,
		componentSlug: entry.componentSlug,
		componentPreview: entry.componentPreview,
	};
}

export function buildEntryPatch(
	row: EntryRow,
	origRow: EntryRow
): Partial<EntryInput> {
	const patch: Partial<EntryInput> = {};
	if (row.name !== origRow.name) {
		patch.name = row.name;
	}
	if (row.tagline !== origRow.tagline) {
		patch.tagline = row.tagline;
	}
	if (row.status !== origRow.status) {
		patch.status = row.status as EntryInput["status"];
	}
	if (row.kind !== origRow.kind) {
		patch.kind = row.kind as EntryInput["kind"];
	}
	if (row.pricing !== origRow.pricing) {
		patch.pricing = row.pricing as EntryInput["pricing"];
	}
	if (row.featured !== origRow.featured) {
		patch.featured = row.featured;
	}
	return patch;
}

export function makeComponentPreview(
	type: string
): ComponentPreview | undefined {
	if (type === "demo") {
		return { type, demoId: COMPONENT_DEMO_IDS[0] };
	}
	if (type === "image" || type === "video") {
		return { type, url: "" };
	}
	return;
}

export function getEntrySlugLabel(kind: EntryInput["kind"]): string {
	if (kind === "component") {
		return "Component slug";
	}
	if (kind === "component-library") {
		return "Library slug";
	}
	return "Slug";
}

export const REASON_LABELS: Record<string, string> = {
	"outdated-info": "Outdated information",
	"wrong-pricing": "Wrong pricing",
	"broken-links": "Broken links",
	"missing-features": "Missing features",
	"incorrect-description": "Incorrect description",
	other: "Other",
};

export const ENTRIES_QUERY_KEY = ["admin", "entries"] as const;
