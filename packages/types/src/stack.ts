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

/** The Stacks directory on the web app: known stacks and listed ones. */
export const STACKS_PATH = "/stacks";
/** Most listed stacks one page of the directory shows. */
export const STACK_DIRECTORY_PAGE = 48;
/** Most logos a stack's card in the directory shows. */
export const STACK_CARD_LOGOS = 6;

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

/** The well-known builder a known stack belongs to. */
export interface KnownStackPerson {
	name: string;
	/** A few words on who they are, such as "Creator of the T3 stack". */
	role: string;
	/** Their own site or profile. */
	url: string;
}

/** A public page where the person said what they use. */
export interface StackSource {
	label: string;
	url: string;
}

/** A tool of a known stack that the catalog does not list yet. */
export interface StackOffCatalogTool {
	name: string;
	url: string;
}

/**
 * What a known stack has on top of a shared one: whose it is, the public
 * sources it was read from, and the tools of it the catalog does not list.
 */
export interface KnownStackInfo {
	elsewhere: StackOffCatalogTool[];
	person: KnownStackPerson;
	sources: StackSource[];
}

/** A shared stack as its public page reads it. */
export interface SharedStack<Entry = Record<string, unknown>> {
	createdAt: string;
	description: string;
	id: string;
	items: SharedStackItem<Entry>[];
	/** Set on a known stack, one Update Night put together from public sources. */
	known?: KnownStackInfo;
	/** True when the stack shows in the Stacks directory. */
	listed: boolean;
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
	/** True when the stack shows in the Stacks directory. */
	listed: boolean;
	title: string;
	updatedAt: string;
}

/** One logo on a stack's card: an entry of the stack. */
export interface StackCardLogo {
	logo?: string;
	name: string;
}

/** A stack as the Stacks directory lists it. */
export interface StackCard {
	description: string;
	id: string;
	itemCount: number;
	/** Set on a known stack: whose it is. */
	known?: KnownStackPerson;
	logos: StackCardLogo[];
	owner: SharedStackOwner;
	title: string;
	updatedAt: string;
}

/**
 * The Stacks directory: the known stacks, then the stacks people chose to
 * list, last changed first. `nextBefore` reads the page after this one.
 */
export interface StackDirectory {
	community: StackCard[];
	known: StackCard[];
	nextBefore?: string;
}
