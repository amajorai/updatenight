import {
	CATALOG_ENTRY_KINDS,
	type CatalogEntryKind,
	COMPONENT_DEMO_IDS,
	type ComponentPreview,
} from "@updatenight/types";

export type EntryPricing =
	| "free"
	| "freemium"
	| "paid"
	| "open-source"
	| "unknown";
export type EntryStatus = "draft" | "published" | "archived";
/** The status changes the row menu and the bulk actions make. */
export type EntryStatusChange = Exclude<EntryStatus, "draft">;

/** The entry form's values; categories and tags are comma separated, key features one per line. */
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
	pricing: EntryPricing;
	repoUrl: string;
	slug: string;
	status: EntryStatus;
	tagline: string;
	tags: string;
}

export interface EntryRow {
	_id: string;
	aiModel?: string | null;
	/** "processing" while a background AI run is pending. */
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

export type UpdateRequestResolution = "resolved" | "dismissed";

/** Every entry kind with its label, in the order the menus list them. */
export const ENTRY_KINDS: { label: string; value: CatalogEntryKind }[] = [
	{ value: "tool", label: "Tool" },
	{ value: "skill", label: "Skill" },
	{ value: "mcp", label: "MCP" },
	{ value: "component-library", label: "Component library" },
	{ value: "component", label: "Component page" },
];

export const ENTRY_STATUSES: { label: string; value: EntryStatus }[] = [
	{ value: "draft", label: "Draft" },
	{ value: "published", label: "Published" },
	{ value: "archived", label: "Archived" },
];

export const ENTRY_PRICINGS: { label: string; value: EntryPricing }[] = [
	{ value: "free", label: "Free" },
	{ value: "freemium", label: "Freemium" },
	{ value: "paid", label: "Paid" },
	{ value: "open-source", label: "Open-source" },
	{ value: "unknown", label: "Unknown" },
];

/** The kinds that need no component library fields. */
export const BASIC_ENTRY_KINDS: readonly CatalogEntryKind[] = [
	"tool",
	"skill",
	"mcp",
];

/** The ENTRY_KINDS an app can store, for its form and grid menus. */
export function entryKindOptions(kinds: readonly CatalogEntryKind[]) {
	return ENTRY_KINDS.filter((kind) => kinds.includes(kind.value));
}

export const EMPTY_ENTRY_FORM: EntryInput = {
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
		pricing: entry.pricing as EntryPricing,
		featured: entry.featured,
		status: entry.status as EntryStatus,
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

/** The fields an inline grid edit can change, as a patch (empty when none changed). */
export function entryGridPatch(
	origRow: EntryRow,
	row: EntryRow
): Partial<EntryInput> {
	const patch: Partial<EntryInput> = {};
	if (row.name !== origRow.name) {
		patch.name = row.name;
	}
	if (row.tagline !== origRow.tagline) {
		patch.tagline = row.tagline;
	}
	if (row.status !== origRow.status) {
		patch.status = row.status as EntryStatus;
	}
	if (row.kind !== origRow.kind) {
		patch.kind = row.kind as CatalogEntryKind;
	}
	if (row.pricing !== origRow.pricing) {
		patch.pricing = row.pricing as EntryPricing;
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

/** Labels of the reasons a visitor can give in an update request. */
export const REASON_LABELS: Record<string, string> = {
	"outdated-info": "Outdated information",
	"wrong-pricing": "Wrong pricing",
	"broken-links": "Broken links",
	"missing-features": "Missing features",
	"incorrect-description": "Incorrect description",
	other: "Other",
};
