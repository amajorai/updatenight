import type {
	BuilderPortfolioResult,
	PublicBuilderProfile,
} from "@updatenight/types";
import {
	IMPORT_MAX_LINKS,
	IMPORT_MAX_PROJECTS,
	type ImportedField,
	type ImportedProject,
	type ImportedProjectState,
	type ProfileImportField,
	type ProfileImportResult,
} from "@updatenight/types/profile-import";
import { ApiError, isOfflineError } from "./api-error";
import { commaList } from "./form-values";
import type { ProfileInput } from "./person-page";

/**
 * The rules of the profile import: what is suggested, what is chosen, and
 * what is saved. The parts on screen are in components/profile-import.
 */

export const PROFILE_IMPORT_API = "/api/community/profile/import";

/** The words of the last onboarding step, which only members see. */
export const IMPORT_STEP_COPY = {
	lead: "Read it from GitHub or a link, then pick what to keep.",
	title: "Fill in your profile",
} as const;

export type ImportSource = "github" | "links" | "resume";

export interface FieldChoice extends ImportedField {
	chosen: boolean;
	id: string;
}

export interface ProjectChoice extends ImportedProject {
	chosen: boolean;
	id: string;
	/** Set once the server has answered for this project. */
	state: ImportedProjectState | null;
}

export interface Suggestions {
	fields: FieldChoice[];
	projects: ProjectChoice[];
}

/** The two things a profile needs that no source can suggest. */
export interface ImportDraft {
	handle: string;
	isPublic: boolean;
}

export const NO_SUGGESTIONS: Suggestions = { fields: [], projects: [] };

export const FIELD_NAMES: Record<ProfileImportField, string> = {
	bio: "About",
	displayName: "Display name",
	headline: "Headline",
	location: "Location",
	skills: "Skills",
	websiteUrl: "Website",
};

/** The most skills a profile holds (community-schemas.ts of the API). */
const MAX_SKILLS = 12;
const HANDLE = /^[a-z0-9][a-z0-9_-]{1,22}[a-z0-9]$/i;
const BETWEEN_LINKS = /[\s,]+/;
const END_SLASHES = /\/+$/;

/** What a first profile starts from, before anything is chosen. */
export function newProfileInput(handle: string, name: string): ProfileInput {
	return {
		accountType: "builder",
		bio: "",
		displayName: name,
		handle,
		headline: "",
		isPublic: true,
		location: "",
		mapPlace: "",
		onMap: false,
		openToWork: false,
		skills: [],
		websiteUrl: undefined,
	};
}

/** The text the profile has now for a field, empty for none. */
export function currentText(
	base: ProfileInput,
	field: ProfileImportField
): string {
	return field === "skills" ? base.skills.join(", ") : (base[field] ?? "");
}

function sameText(a: string, b: string): boolean {
	const plain = (text: string) =>
		text.trim().replace(END_SLASHES, "").toLowerCase();
	return plain(a) === plain(b);
}

/** The saved skills, then the new ones, each once and 12 at most. */
function joinSkills(saved: readonly string[], more: readonly string[]) {
	const all = new Map<string, string>();
	for (const skill of [...saved, ...more]) {
		const key = skill.toLowerCase();
		if (!all.has(key)) {
			all.set(key, skill);
		}
	}
	return [...all.values()].slice(0, MAX_SKILLS);
}

/** Whether the profile already says this, so there is nothing to suggest. */
function isKnown(base: ProfileInput, { field, value }: ImportedField): boolean {
	return field === "skills"
		? joinSkills(base.skills, commaList(value)).length === base.skills.length
		: sameText(currentText(base, field), value);
}

/**
 * Adds what a source found to the list. A suggestion for an empty field
 * starts chosen; one that would replace something, and every project, waits
 * for the member to choose it.
 */
export function addSuggestions(
	now: Suggestions,
	found: ProfileImportResult,
	base: ProfileInput
): Suggestions {
	const fields = [...now.fields];
	for (const suggestion of found.fields) {
		const isListed = fields.some(
			(listed) =>
				listed.field === suggestion.field &&
				sameText(listed.value, suggestion.value)
		);
		if (isListed || isKnown(base, suggestion)) {
			continue;
		}
		fields.push({
			...suggestion,
			chosen: !(
				currentText(base, suggestion.field) ||
				fields.some(
					(listed) => listed.field === suggestion.field && listed.chosen
				)
			),
			id: `${suggestion.field} ${suggestion.value}`,
		});
	}
	const projects = [...now.projects];
	for (const project of found.projects) {
		const id = project.sourceUrl ?? project.demoUrl ?? project.title;
		if (!projects.some((listed) => listed.id === id)) {
			projects.push({ ...project, chosen: false, id, state: null });
		}
	}
	return { fields, projects };
}

/** Something was found that the profile does not have yet. */
function hasNews(found: ProfileImportResult, base: ProfileInput): boolean {
	const { fields, projects } = addSuggestions(NO_SUGGESTIONS, found, base);
	return fields.length + projects.length > 0;
}

/** What a source that could be read says: whether there is something to pick. */
export function foundText(
	found: ProfileImportResult,
	base: ProfileInput
): string {
	if (found.fields.length + found.projects.length === 0) {
		return "There was nothing to fill in from here.";
	}
	return hasNews(found, base)
		? "Done. Pick what to keep below."
		: "Your profile already has all of this.";
}

/** What the links that could not be read say, when others maybe could. */
export function failedText(
	found: ProfileImportResult,
	base: ProfileInput
): string {
	const failed = (found.failed ?? []).join(", ");
	const text = `We could not read ${failed}. Some sites do not allow it.`;
	return hasNews(found, base)
		? `${text} Pick what to keep from the rest below.`
		: text;
}

/** Chooses a suggestion or takes it back. One per field, but skills add up. */
export function toggleField(now: Suggestions, id: string): Suggestions {
	const target = now.fields.find((choice) => choice.id === id);
	if (!target) {
		return now;
	}
	const chosen = !target.chosen;
	return {
		...now,
		fields: now.fields.map((choice) => {
			if (choice.id === id) {
				return { ...choice, chosen };
			}
			const isReplaced =
				chosen && choice.field === target.field && choice.field !== "skills";
			return isReplaced ? { ...choice, chosen: false } : choice;
		}),
	};
}

export function chosenProjects(now: Suggestions): ProjectChoice[] {
	return now.projects.filter((project) => project.chosen);
}

/** Whether as many projects are chosen as one request takes. */
export function isProjectListFull(now: Suggestions): boolean {
	return chosenProjects(now).length >= IMPORT_MAX_PROJECTS;
}

export function toggleProject(now: Suggestions, id: string): Suggestions {
	return {
		...now,
		projects: now.projects.map((project) =>
			project.id === id && (project.chosen || !isProjectListFull(now))
				? { ...project, chosen: !project.chosen }
				: project
		),
	};
}

export function setTagline(
	now: Suggestions,
	id: string,
	tagline: string
): Suggestions {
	return {
		...now,
		projects: now.projects.map((project) =>
			project.id === id ? { ...project, tagline } : project
		),
	};
}

/** How many suggestions a save would use. Projects need a public profile. */
export function chosenCount(now: Suggestions, isPublic: boolean): number {
	const fields = now.fields.filter((choice) => choice.chosen).length;
	return fields + (isPublic ? chosenProjects(now).length : 0);
}

/** The profile to save: as it is now, with the chosen suggestions in it. */
export function importedProfile(
	base: ProfileInput,
	now: Suggestions,
	draft: ImportDraft
): ProfileInput {
	const next: ProfileInput = {
		...base,
		handle: draft.handle.trim(),
		isPublic: draft.isPublic,
	};
	for (const { chosen, field, value } of now.fields) {
		if (!chosen) {
			continue;
		}
		if (field === "skills") {
			next.skills = joinSkills(next.skills, commaList(value));
		} else {
			next[field] = value;
		}
	}
	return next;
}

/** The body of a chosen project, as the project rules want it. */
export function projectBody(project: ProjectChoice) {
	const tagline = project.tagline.trim();
	return {
		category: project.category,
		demoUrl: project.demoUrl,
		description: project.description.trim() || tagline,
		sourceUrl: project.sourceUrl,
		tagline,
		tags: project.tags,
		title: project.title,
		type: project.type,
	};
}

/** The list after the server's answer: what is on the page is done. */
export function withStates(
	now: Suggestions,
	sent: readonly ProjectChoice[],
	states: readonly ImportedProjectState[]
): Suggestions {
	const answers = new Map(sent.map(({ id }, at) => [id, states[at] ?? null]));
	return {
		...now,
		projects: now.projects.map((project) => {
			const state = answers.get(project.id);
			return state ? { ...project, chosen: state === "later", state } : project;
		}),
	};
}

/** What the page says after a save, with what it left as it was. */
export function savedText(states: readonly ImportedProjectState[]): string {
	const existing = states.filter((state) => state === "existing").length;
	if (existing === 0) {
		return "Your profile is saved";
	}
	return existing === 1
		? "Your profile is saved. 1 project was already on your page."
		: `Your profile is saved. ${existing} projects were already on your page.`;
}

/** What the member still has to fill in before a save, or null. */
export function missingText(
	now: Suggestions,
	draft: ImportDraft
): string | null {
	if (!HANDLE.test(draft.handle.trim())) {
		return "Use 3 to 24 letters, numbers, - and _ for your handle.";
	}
	const unnamed = draft.isPublic
		? chosenProjects(now).find((project) => !project.tagline.trim())
		: undefined;
	return unnamed ? `Write one line about ${unnamed.title} first.` : null;
}

/** The links of a pasted text, split at spaces, commas and new lines. */
export function linksOf(text: string): string[] {
	return [...new Set(text.split(BETWEEN_LINKS).filter(Boolean))];
}

export function linksProblem(links: readonly string[]): string | null {
	if (links.length === 0) {
		return "Paste a link first.";
	}
	return links.length > IMPORT_MAX_LINKS
		? `Read up to ${IMPORT_MAX_LINKS} links at a time.`
		: null;
}

const READ_ERRORS: Record<ImportSource, Record<number, string>> = {
	github: {
		400: "That is not a GitHub username.",
		404: "There is no public GitHub profile with that name.",
		409: "Connect GitHub on your account page first.",
		503: "GitHub is busy with our requests. Try again in an hour.",
	},
	links: {
		400: "Use full web addresses, such as https://example.com.",
	},
	resume: {
		400: "Choose a file first.",
		404: "Reading a resume is switched off for now.",
		413: "Use a file of up to 2 MB.",
		415: "Use a PDF or a plain text file.",
		422: "We could not read text in this file. A scanned or locked resume can not be read.",
		503: "Other resumes are being read. Try again in a few seconds.",
	},
};
const READ_FAILED: Record<ImportSource, string> = {
	github: "GitHub did not answer. Try again in a moment.",
	links: "We could not read that. Try again in a moment.",
	resume: "We could not read this file. Try again in a moment.",
};

function statusOf(error: unknown): number {
	return error instanceof ApiError ? error.status : 0;
}

/** Why a source could not be read, in words for the member. */
export function readErrorText(source: ImportSource, error: unknown): string {
	if (isOfflineError(error)) {
		return (error as Error).message;
	}
	const status = statusOf(error);
	if (status === 401) {
		return "Sign in again to import.";
	}
	if (status === 429) {
		return "That is a lot of imports. Try again in an hour.";
	}
	return READ_ERRORS[source][status] ?? READ_FAILED[source];
}

/** Why a save failed, and what is saved already. */
export function saveErrorText(
	part: "profile" | "projects",
	error: unknown
): string {
	if (isOfflineError(error)) {
		return (error as Error).message;
	}
	if (part === "projects") {
		return "Your profile is saved, but the projects were not all added. Try again: nothing is added twice.";
	}
	const status = statusOf(error);
	if (status === 400) {
		return "Check your name, handle and website, then save again.";
	}
	return status === 409
		? "That handle is already taken."
		: "Your profile was not saved. Try again in a moment.";
}

/**
 * What the import needs to know of the member on the onboarding, from their
 * own profile and account.
 */
export interface OnboardingImporter {
	defaultHandle: string;
	defaultName: string;
	profile: PublicBuilderProfile | null;
}

export type OwnProfileAnswer = Pick<BuilderPortfolioResult, "profile">;
