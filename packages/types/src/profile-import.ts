import type { BuildProjectType } from "./community.ts";

/**
 * What the profile import found in GitHub, a link or a resume. These are
 * only suggestions: the server stores none of them. A member saves the ones
 * they want: fields with the profile route, projects with the import's own.
 */

/** The profile fields an import can suggest a value for. */
export const PROFILE_IMPORT_FIELDS = [
	"displayName",
	"headline",
	"bio",
	"location",
	"websiteUrl",
	"skills",
] as const;
export type ProfileImportField = (typeof PROFILE_IMPORT_FIELDS)[number];

/** The most links read in one go. */
export const IMPORT_MAX_LINKS = 5;

/** The most projects added in one go: a member's hourly project budget. */
export const IMPORT_MAX_PROJECTS = 10;

/** The largest resume file, in bytes. */
export const RESUME_MAX_BYTES = 2 * 1024 * 1024;

export interface ImportedField {
	field: ProfileImportField;
	/** Where it was found, in words: "GitHub", "Resume" or a site's host. */
	source: string;
	/** The suggested text. Skills are one text with commas between them. */
	value: string;
}

export interface ImportedProject {
	category: string;
	demoUrl?: string;
	description: string;
	source: string;
	sourceUrl?: string;
	/** Empty when the source has no description. */
	tagline: string;
	tags: string[];
	title: string;
	type: BuildProjectType;
}

export interface ProfileImportResult {
	/** Links that could not be read, as they were sent. */
	failed?: string[];
	fields: ImportedField[];
	projects: ImportedProject[];
}

/**
 * What happened to a chosen project: added now, already on the page (by its
 * link or name), or not added because the hourly budget is used up.
 */
export type ImportedProjectState = "added" | "existing" | "later";

/** The answer to adding chosen projects, in the order they were sent. */
export interface ImportProjectsResult {
	states: ImportedProjectState[];
}

/** Which sources this member can import from. */
export interface ProfileImportStatus {
	/** GitHub is one of the member's sign-in methods. */
	github: { linked: boolean };
	/** Reading a resume is switched on. */
	resume: boolean;
}
