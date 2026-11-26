import type { EntryKind } from "./entry.ts";

export type ScrapeJobStatus = "queued" | "running" | "done" | "failed";

export type ScrapeSourceKind =
	| "github"
	| "discord"
	| "text-paste"
	| "url"
	| "telegram"
	| "component-library";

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
	sourceKind: ScrapeSourceKind;
	status: ScrapeJobStatus;
	updatedAt: Date;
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
