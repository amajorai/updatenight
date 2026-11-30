export interface NewsRow {
	_id: string;
	aiModel?: string | null;
	/** "processing" while a background AI run is pending. */
	aiProcessed: boolean | "processing";
	aiProcessedAt?: string | null;
	category?: string | null;
	createdAt: string;
	postedAt: string;
	sentiment?: string | null;
	sourceKind?: string;
	sourceName: string;
	sourceUrl: string;
	status: string;
	summary: string;
	title: string;
	topics: string[];
}

export type NewsStatus = "draft" | "published";

export interface NewsInput {
	postedAt: string;
	sourceName: string;
	sourceUrl: string;
	status: NewsStatus;
	summary: string;
	title: string;
	/** Comma separated. */
	topics: string;
}

/** An empty news form, posted today. */
export function emptyNewsForm(): NewsInput {
	return {
		title: "",
		summary: "",
		sourceUrl: "",
		sourceName: "",
		postedAt: new Date().toISOString().slice(0, 10),
		topics: "",
		status: "draft",
	};
}

export function newsToFormValues(row: NewsRow): NewsInput {
	return {
		title: row.title,
		summary: row.summary,
		sourceUrl: row.sourceUrl,
		sourceName: row.sourceName,
		postedAt: row.postedAt.slice(0, 10),
		topics: row.topics.join(", "),
		status: row.status as NewsStatus,
	};
}

/** The fields an inline grid edit can change, as a patch (empty when none changed). */
export function newsGridPatch(
	before: NewsRow,
	after: NewsRow
): Partial<NewsInput> {
	const patch: Partial<NewsInput> = {};
	if (after.title !== before.title) {
		patch.title = after.title;
	}
	if (after.status !== before.status) {
		patch.status = after.status as NewsStatus;
	}
	if (after.sourceName !== before.sourceName) {
		patch.sourceName = after.sourceName;
	}
	return patch;
}
