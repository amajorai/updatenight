// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export interface NewsRow {
	_id: string;
	title: string;
	summary: string;
	sourceUrl: string;
	sourceName: string;
	postedAt: string;
	topics: string[];
	status: string;
	aiProcessed: boolean;
	sourceKind?: string;
	createdAt: string;
}

export interface NewsInput {
	title: string;
	summary: string;
	sourceUrl: string;
	sourceName: string;
	postedAt: string;
	topics: string;
	status: "draft" | "published";
}

export const EMPTY_NEWS_FORM: NewsInput = {
	title: "",
	summary: "",
	sourceUrl: "",
	sourceName: "",
	postedAt: new Date().toISOString().slice(0, 10),
	topics: "",
	status: "draft",
};

export const NEWS_QUERY_KEY = ["admin", "news"] as const;

export function newsToFormValues(row: NewsRow): NewsInput {
	return {
		title: row.title,
		summary: row.summary,
		sourceUrl: row.sourceUrl,
		sourceName: row.sourceName,
		postedAt: row.postedAt.slice(0, 10),
		topics: row.topics.join(", "),
		status: row.status as NewsInput["status"],
	};
}
