import type { CatalogEntryKind, EntryKind } from "./entry.ts";

export type ScrapeJobStatus = "queued" | "running" | "done" | "failed";

export type ScrapeSourceKind =
	| "github"
	| "discord"
	| "text-paste"
	| "url"
	| "telegram"
	| "component-library"
	| "feed"
	| "reference"
	| "trending";

export interface RawCandidate {
	discoveredAt: Date;
	rawHtml?: string;
	rawText?: string;
	sourceKind: ScrapeSourceKind;
	sourceRef?: string;
	url: string;
}

export interface ScrapeJob {
	_id: string;
	completedAt?: Date;
	createdAt: Date;
	errors: string[];
	extractedCount: number;
	inputSize: number;
	retryAt?: Date;
	sourceKind: ScrapeSourceKind;
	stage?: string;
	/** Bulk pipeline counts per stage, for example stats.triage.triaged. */
	stats?: Record<string, Record<string, number>>;
	status: ScrapeJobStatus;
	updatedAt: Date;
}

export type TriageType = "catalog" | "news" | "skip";

export interface RawSourceTriage {
	at?: Date;
	kind?: CatalogEntryKind;
	kindCorrection?: string;
	model?: string;
	skipReason?: string;
	type: TriageType;
}

/** Counts of the bulk pipeline, as shown on the admin Scrape page. */
export interface PipelineCounts {
	catalog: number;
	extracted: number;
	failed: number;
	ingested: number;
	news: number;
	newsWritten: number;
	skipped: number;
	triaged: number;
	waitingExtract: number;
	waitingNews: number;
	waitingTriage: number;
}

export interface Candidate {
	_id: string;
	confidence: number;
	createdAt: Date;
	homepageUrl: string;
	jobId: string;
	kind: EntryKind;
	name: string;
	rawData: Record<string, unknown>;
	rejectionReason?: string;
	status: "pending" | "approved" | "rejected";
	tagline: string;
	updatedAt: Date;
}
