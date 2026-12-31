import type { CatalogEntryKind } from "@updatenight/types";
import {
	SHARED_STACK_MAX_PER_OWNER,
	SHARED_STACK_TITLE_MAX,
	type SharedStackItemInput,
	type SharedStackSummary,
} from "@updatenight/types/stack";
import { ApiError, OfflineError } from "./api-error";
import {
	type CatalogCartItem,
	MAX_CATALOG_CART_ITEMS,
	type NewCatalogCartItem,
} from "./catalog-cart";
import { clampText, cleanShareLine, SHARE_TEXT_MAX } from "./share/text";

// A Stack item's id is its kind and the entry's id, as "tool:<24 hex>".
const CART_ITEM_ID = /^([a-z-]+):([0-9a-f]{24})$/i;
const SPACES = /\s+/;

/**
 * What a shared stack is made from: the selected items of the Stack, each as
 * the kind and id of its catalog entry. Notes for the agent are left out on
 * purpose, they stay in this browser.
 */
export function sharedStackItemsFromCart(
	items: readonly CatalogCartItem[]
): SharedStackItemInput[] {
	const shared: SharedStackItemInput[] = [];
	for (const item of items) {
		const match = item.selected ? CART_ITEM_ID.exec(item.id) : null;
		if (match?.[2] && match[1] === item.kind) {
			shared.push({ id: match[2].toLowerCase(), kind: item.kind });
		}
	}
	return shared;
}

/**
 * Whether the note of an item shows. `chosen` is what the person last did with
 * it, opening, closing or writing; until then a note with text shows.
 */
export function isNoteOpen(chosen: boolean | undefined, text: string): boolean {
	return chosen ?? text !== "";
}

/** Whether the prompt on the page is the one that was copied last. */
export function isPromptCopied(copied: string | null, prompt: string): boolean {
	return copied !== null && copied === prompt;
}

/** What the Edit form of a shared stack can change. */
export interface StackDetails {
	description: string;
	listed: boolean;
	title: string;
}

/**
 * What to send for an edited stack: only what was changed in the form. The
 * page can be older than a change made elsewhere, and sending all of it would
 * undo that one. Null when nothing was changed.
 */
export function stackDetailChanges(
	shown: StackDetails,
	edited: StackDetails
): Partial<StackDetails> | null {
	const changes: Partial<StackDetails> = {
		...(edited.title.trim() === shown.title ? {} : { title: edited.title }),
		...(edited.description.trim() === shown.description
			? {}
			: { description: edited.description }),
		...(edited.listed === shown.listed ? {} : { listed: edited.listed }),
	};
	return Object.keys(changes).length > 0 ? changes : null;
}

/** The owner's list without one stack, for example a deleted one. */
export function stacksWithout(
	stacks: readonly SharedStackSummary[],
	id: string
): SharedStackSummary[] {
	return stacks.filter((stack) => stack.id !== id);
}

/**
 * The owner's list after an update of one stack, which is first then. A stack
 * that was deleted while the update was on its way stays away.
 */
export function stacksWithUpdated(
	stacks: readonly SharedStackSummary[],
	updated: SharedStackSummary
): SharedStackSummary[] {
	return stacks.some((stack) => stack.id === updated.id)
		? [updated, ...stacksWithout(stacks, updated.id)]
		: [...stacks];
}

/** The title a new shared stack starts with: "Ada's stack", or "My stack". */
export function defaultStackTitle(name: string | null | undefined): string {
	const first = (name ?? "").trim().split(SPACES)[0] ?? "";
	const title = `${first}'s stack`;
	return first && title.length <= SHARED_STACK_TITLE_MAX ? title : "My stack";
}

/** The kinds in the order a shared stack shows them, each with its heading. */
export const STACK_KIND_SECTIONS: readonly {
	kind: CatalogEntryKind;
	title: string;
}[] = [
	{ kind: "tool", title: "Tools" },
	{ kind: "skill", title: "Agent skills" },
	{ kind: "mcp", title: "MCP servers" },
	{ kind: "component-library", title: "Component libraries" },
	{ kind: "component", title: "Components" },
];

/** The items of a stack by kind, in the order above. Kinds without items are left out. */
export function groupStackItems<T extends { kind: CatalogEntryKind }>(
	items: readonly T[]
): { items: T[]; kind: CatalogEntryKind; title: string }[] {
	return STACK_KIND_SECTIONS.map((section) => ({
		...section,
		items: items.filter((item) => item.kind === section.kind),
	})).filter((section) => section.items.length > 0);
}

/**
 * What "Add all to your stack" does for a stack: which items go in, how many
 * are in the stack already and how many do not fit under its limit.
 */
export function planAddAll(
	wanted: readonly NewCatalogCartItem[],
	cart: readonly Pick<CatalogCartItem, "id">[],
	limit: number = MAX_CATALOG_CART_ITEMS
): { add: NewCatalogCartItem[]; already: number; noRoom: number } {
	const taken = new Set(cart.map((item) => item.id));
	const add: NewCatalogCartItem[] = [];
	let already = 0;
	let noRoom = 0;
	for (const item of wanted) {
		if (taken.has(item.id)) {
			already += 1;
		} else if (cart.length + add.length >= limit) {
			noRoom += 1;
		} else {
			taken.add(item.id);
			add.push(item);
		}
	}
	return { add, already, noRoom };
}

const plural = (count: number, word: string) =>
	`${count} ${word}${count === 1 ? "" : "s"}`;

/** "12 items" or "1 item". */
export function stackItemCount(count: number): string {
	return plural(count, "item");
}

/**
 * What the owner reads when a shared stack holds fewer items than were sent,
 * since the server keeps only what the catalog still lists. Empty when it
 * kept them all.
 */
export function leftOutMessage(sent: number, kept: number): string {
	const leftOut = sent - kept;
	if (leftOut <= 0) {
		return "";
	}
	return leftOut === 1
		? "1 item was left out because it is no longer in the catalog."
		: `${leftOut} items were left out because they are no longer in the catalog.`;
}

/** What the visitor reads after "Add all to your stack". */
export function addAllMessage(plan: {
	add: readonly unknown[];
	already: number;
	noRoom: number;
}): string {
	const parts: string[] = [];
	if (plan.add.length > 0) {
		parts.push(`Added ${plural(plan.add.length, "item")} to your stack.`);
	}
	if (plan.already > 0) {
		parts.push(
			plan.add.length === 0 && plan.noRoom === 0
				? "Everything here is in your stack already."
				: `${plan.already} already there.`
		);
	}
	if (plan.noRoom > 0) {
		parts.push(
			`Your stack is full, so ${plural(plan.noRoom, "item")} did not fit.`
		);
	}
	return parts.join(" ");
}

/** The prefilled post for a shared stack: whose it is and how much is in it. */
export function stackShareText({
	itemCount,
	ownerName,
	title,
}: {
	itemCount: number;
	ownerName: string;
	title: string;
}): string {
	return clampText(
		`${cleanShareLine(title)} by ${cleanShareLine(ownerName)}, ${stackItemCount(itemCount)} on Update Night.`,
		SHARE_TEXT_MAX
	);
}

/** What went wrong with a shared stack, in words for the person who tried. */
export function stackErrorMessage(error: unknown, fallback: string): string {
	if (error instanceof OfflineError) {
		return error.message;
	}
	if (!(error instanceof ApiError)) {
		return fallback;
	}
	switch (error.status) {
		case 400:
			return "None of these items are in the catalog any more.";
		case 401:
			return "Sign in to share a stack.";
		case 403:
			return "Only the owner can change this stack.";
		case 404:
			return "This stack no longer exists.";
		case 409:
			return `You can share up to ${SHARED_STACK_MAX_PER_OWNER} stacks. Delete one to share another.`;
		case 429:
			return "Too many changes in a short time. Try again in a while.";
		default:
			return fallback;
	}
}
