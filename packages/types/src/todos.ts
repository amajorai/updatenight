/**
 * The public todo list of a member: what they plan to do, and what they
 * finished with its date. Items are typed by the owner, or come from their
 * closed issues and merged pull requests in public GitHub repositories.
 */

/** Characters of one item. */
export const TODO_MAX_LENGTH = 200;
/** Items one member may have open at the same time. */
export const TODO_MAX_OPEN = 100;
/** Finished items on one page of the list. */
export const TODO_DONE_PAGE = 30;

export const TODO_SOURCES = ["manual", "github"] as const;
export type TodoSource = (typeof TODO_SOURCES)[number];

export const TODO_GITHUB_KINDS = ["issue", "pull-request"] as const;
export type TodoGithubKind = (typeof TODO_GITHUB_KINDS)[number];

export interface TodoProject {
	id: string;
	title: string;
}

export interface TodoEntry {
	createdAt: string;
	/** When it was finished, null while it is open. */
	doneAt: string | null;
	/** Where an imported item comes from, null for a typed one. */
	github: { kind: TodoGithubKind; repo: string; url: string } | null;
	id: string;
	project: TodoProject | null;
	text: string;
}

/** The owner's GitHub import. Nobody else gets it. */
export interface TodoGithubState {
	enabled: boolean;
	/** Imported items on the list now. */
	imported: number;
	lastSyncedAt: string | null;
	/** GitHub is one of the owner's sign-in methods. */
	linked: boolean;
	/** The import stopped by itself because that GitHub link went away. */
	unlinked: boolean;
}

export interface TodoDonePage {
	done: TodoEntry[];
	/** Ask for the next page with it; null on the last page. */
	nextCursor: string | null;
}

export interface TodoListResult extends TodoDonePage {
	counts: { done: number; open: number };
	/** Null for visitors, and while the import is off on this server. */
	github: TodoGithubState | null;
	open: TodoEntry[];
	own: boolean;
	/** The owner's projects an item can be linked to; empty for visitors. */
	projects: TodoProject[];
}

const SPACES = /\s+/g;

/** One line of text: line breaks and runs of spaces become one space. */
export function normalizeTodoText(text: string): string {
	return text.replace(SPACES, " ").trim();
}
