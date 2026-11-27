export type NewsStatus = "draft" | "published";

export type NewsSourceKind =
	| "discord"
	| "telegram"
	| "github"
	| "text-paste"
	| "manual"
	| "agent";

export interface NewsItem {
	_id: string;
	ingestedAt: Date;
	postedAt: Date;
	relatedEntries: string[];
	source: { kind: NewsSourceKind; ref?: string };
	sourceName: string;
	sourceUrl: string;
	status: NewsStatus;
	summary: string;
	title: string;
	topics: string[];
}
