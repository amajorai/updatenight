// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export interface EntryInput {
	kind: "tool" | "skill" | "mcp";
	name: string;
	slug: string;
	tagline: string;
	description: string;
	homepageUrl: string;
	repoUrl: string;
	docsUrl: string;
	installSnippet: string;
	categories: string;
	tags: string;
	pricing: "free" | "freemium" | "paid" | "open-source" | "unknown";
	featured: boolean;
	status: "draft" | "published" | "archived";
	bodyOverview: string;
	bodyUseCases: string;
	bodyKeyFeatures: string;
	bodyLimitations: string;
	bodyGettingStarted: string;
}

export interface EntryRow {
	_id: string;
	kind: string;
	slug: string;
	name: string;
	tagline: string;
	description: string;
	homepageUrl: string;
	repoUrl: string;
	docsUrl: string;
	installSnippet: string;
	categories: string[];
	tags: string[];
	pricing: string;
	featured: boolean;
	status: string;
	aiProcessed: boolean;
	pendingRequests: number;
	ogImage?: string;
	screenshots?: string[];
	body?: {
		overview?: string;
		useCases?: string;
		keyFeatures?: string[];
		limitations?: string;
		gettingStarted?: string;
	} | null;
	createdAt: string;
	publishedAt: string | undefined;
}

export interface UpdateRequestRow {
	_id: string;
	reasons: string[];
	comment?: string;
	status: string;
	createdAt: string;
}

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

export function formatEntryDate(value: string | Date): string {
	return new Intl.DateTimeFormat("en-US", {
		dateStyle: "short",
		timeZone: "UTC",
	}).format(new Date(value));
}

export function entryToFormValues(entry: EntryRow): EntryInput {
	return {
		kind: entry.kind as EntryInput["kind"],
		name: entry.name,
		slug: entry.slug,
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
	};
}

export const ENTRIES_QUERY_KEY = ["admin", "entries"] as const;

export const REASON_LABELS: Record<string, string> = {
	"outdated-info": "Outdated information",
	"wrong-pricing": "Wrong pricing",
	"broken-links": "Broken links",
	"missing-features": "Missing features",
	"incorrect-description": "Incorrect description",
	other: "Other",
};
