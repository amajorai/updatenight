import type { CatalogEntryKind } from "./entry.ts";

/**
 * A shared stack: a list of catalog entries somebody published from their
 * Stack under a link of its own. The notes of the Stack (instructions for an
 * item or for the project) are private and are never part of it.
 */

/** Most entries one shared stack holds, the limit of the Stack itself. */
export const SHARED_STACK_MAX_ITEMS = 100;
/** Most shared stacks one account owns. */
export const SHARED_STACK_MAX_PER_OWNER = 50;
export const SHARED_STACK_TITLE_MAX = 80;
export const SHARED_STACK_DESCRIPTION_MAX = 280;

/** The public id of a shared stack: 12 lowercase letters and digits. */
export const SHARED_STACK_ID_PATTERN = /^[a-z0-9]{12}$/;

/** The page of a shared stack on the web app. */
export function sharedStackPath(id: string): string {
	return `/stacks/${id}`;
}

/** One entry to share, as the Stack names it. */
export interface SharedStackItemInput {
	/** The id of the catalog entry. */
	id: string;
	kind: CatalogEntryKind;
}

/** Who shared a stack, as far as the public may know. */
export interface SharedStackOwner {
	/** The handle of the public profile, when the owner has one. */
	handle?: string;
	name: string;
}

/**
 * One entry of a shared stack. `entry` is the entry as the catalog lists it
 * today; without it the entry is no longer listed and only the name, tagline
 * and link kept at sharing time are left.
 */
export interface SharedStackItem<Entry = Record<string, unknown>> {
	entry?: Entry;
	entryId: string;
	href: string;
	kind: CatalogEntryKind;
	name: string;
	tagline: string;
}

/** A shared stack as its public page reads it. */
export interface SharedStack<Entry = Record<string, unknown>> {
	createdAt: string;
	description: string;
	id: string;
	items: SharedStackItem<Entry>[];
	/** True when the signed-in reader owns the stack. */
	mine: boolean;
	owner: SharedStackOwner;
	title: string;
	updatedAt: string;
}

/** A shared stack in the owner's own list. */
export interface SharedStackSummary {
	createdAt: string;
	description: string;
	id: string;
	itemCount: number;
	title: string;
	updatedAt: string;
}
