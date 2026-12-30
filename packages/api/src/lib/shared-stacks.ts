import { createHash, randomInt } from "node:crypto";
import {
	CATALOG_ENTRY_KINDS,
	type CatalogEntryKind,
} from "@updatenight/types/entry";
import { entryPagePath } from "@updatenight/types/entry-path";
import {
	SHARED_STACK_DESCRIPTION_MAX,
	SHARED_STACK_ID_PATTERN,
	SHARED_STACK_MAX_ITEMS,
	SHARED_STACK_TITLE_MAX,
	type SharedStackItemInput,
	type SharedStackOwner,
	type SharedStackSummary,
	type SharedStack as SharedStackView,
} from "@updatenight/types/stack";
import { z } from "zod";
import { withComponentLibraries } from "./component-libraries.ts";
import { entryBrandsOf, withEntryBrandsFrom } from "./entry-brands.ts";
import { ENTRY_LIST_FIELDS } from "./entry-list-query.ts";
import { knownStackDefinition, resolveKnownStacks } from "./known-stacks.ts";
import { withLibraryStats } from "./library-stats.ts";
import { entryIdSchema } from "./public-writes.ts";

const SPACES = /\s+/g;

// A title or a description: one line, whatever was pasted. The length is
// checked on the cleaned text, so a run of spaces never counts against it.
const oneLine = (min: number, max: number) =>
	z
		.string()
		.max(max * 4)
		.transform((value) => value.replace(SPACES, " ").trim())
		.pipe(z.string().min(min).max(max));

const titleInput = oneLine(1, SHARED_STACK_TITLE_MAX);
const descriptionInput = oneLine(0, SHARED_STACK_DESCRIPTION_MAX);
const itemsInput = z
	.array(
		z.object({
			id: entryIdSchema,
			kind: z.enum(CATALOG_ENTRY_KINDS),
		})
	)
	.min(1)
	.max(SHARED_STACK_MAX_ITEMS);

// The whole request: entries are named by id and kind only. A note, a name
// or a link sent along is dropped, so nothing private of a Stack and no text
// of the caller's own ends up on a public page.
// `listed` puts the stack in the Stacks directory. A request without it
// makes a link only, as sharing did before the directory.
// `stackKey` names one sending: the same key again answers the stack that the
// first request made, so a second try after a lost answer makes no second one.
export const sharedStackInput = z.object({
	title: titleInput,
	description: descriptionInput.optional(),
	items: itemsInput,
	listed: z.boolean().optional(),
	stackKey: z.uuid().optional(),
});

export const sharedStackUpdate = z
	.object({
		title: titleInput.optional(),
		description: descriptionInput.optional(),
		items: itemsInput.optional(),
		listed: z.boolean().optional(),
	})
	.refine(
		(value) =>
			value.title !== undefined ||
			value.description !== undefined ||
			value.items !== undefined ||
			value.listed !== undefined,
		{ message: "Nothing to change" }
	);

const ID_ALPHABET = "abcdefghijklmnopqrstuvwxyz0123456789";
const ID_LENGTH = 12;

/** A new id for the link of a shared stack: 12 random letters and digits. */
export function newSharedStackId(): string {
	let id = "";
	for (let index = 0; index < ID_LENGTH; index += 1) {
		id += ID_ALPHABET[randomInt(ID_ALPHABET.length)];
	}
	return id;
}

/**
 * The id of the stack one sending makes: always the same for the same person
 * and key, so the unique index on the id refuses a second stack. Nobody can
 * tell it from a random id, or read the person or the key from it.
 */
export function sharedStackIdOfSending(
	ownerId: string,
	stackKey: string
): string {
	const digest = createHash("sha256")
		.update(`${ownerId}\n${stackKey.toLowerCase()}`)
		.digest();
	return Array.from(
		digest.subarray(0, ID_LENGTH),
		(byte) => ID_ALPHABET[byte % ID_ALPHABET.length]
	).join("");
}

export function isSharedStackId(value: string): boolean {
	return SHARED_STACK_ID_PATTERN.test(value);
}

/** One entry of a shared stack as it is stored. */
export interface StoredStackItem {
	entryId: unknown;
	href: string;
	kind: CatalogEntryKind;
	name: string;
	slug: string;
	tagline?: string;
}

/** A shared stack as it is stored. */
export interface StoredStack {
	createdAt: Date;
	description?: string;
	items: StoredStackItem[];
	/** Shown in the Stacks directory. Missing on stacks shared before it. */
	listed?: boolean;
	ownerId: string;
	publicId: string;
	title: string;
	updatedAt: Date;
}

interface CatalogRow {
	_id: unknown;
	componentLibrarySlug?: string;
	componentSlug?: string;
	kind: CatalogEntryKind;
	name: string;
	slug: string;
	tagline?: string;
}

/**
 * The entries to store for a request, in the order asked for and each entry
 * once. The name, tagline and link are read from the catalog, never taken
 * from the caller. An entry that is not published, has another kind than the
 * one named, or has no page is left out.
 */
export async function stackItemsFor(
	input: readonly SharedStackItemInput[]
): Promise<StoredStackItem[]> {
	const kindById = new Map<string, CatalogEntryKind>();
	for (const item of input) {
		const id = item.id.toLowerCase();
		if (!kindById.has(id)) {
			kindById.set(id, item.kind);
		}
	}
	const { Entry } = await import("@updatenight/db");
	const rows = (await Entry.find({
		_id: { $in: [...kindById.keys()] },
		status: "published",
	})
		.select("kind slug name tagline componentLibrarySlug componentSlug")
		.lean()) as unknown as CatalogRow[];
	const rowById = new Map(rows.map((row) => [String(row._id), row]));
	const items: StoredStackItem[] = [];
	for (const [id, kind] of kindById) {
		const row = rowById.get(id);
		const href = row && row.kind === kind ? entryPagePath(row) : null;
		if (row && href) {
			items.push({
				entryId: id,
				href,
				kind,
				name: row.name.slice(0, 200),
				slug: row.slug,
				tagline: (row.tagline ?? "").slice(0, 500),
			});
		}
	}
	return items;
}

export function toStackSummary(stack: StoredStack): SharedStackSummary {
	return {
		createdAt: new Date(stack.createdAt).toISOString(),
		description: stack.description ?? "",
		id: stack.publicId,
		itemCount: stack.items.length,
		listed: stack.listed === true,
		title: stack.title,
		updatedAt: new Date(stack.updatedAt).toISOString(),
	};
}

type ListedRow = Record<string, unknown> & {
	_id: unknown;
	brandId?: unknown;
	kind?: unknown;
};

// The entries of a stack that the catalog still lists, as the entry lists
// answer them: with the maker, a single component with its library, and a
// library with its component count and photos.
async function listedEntries(
	items: readonly StoredStackItem[]
): Promise<Map<string, Record<string, unknown>>> {
	if (items.length === 0) {
		return new Map();
	}
	const { Entry } = await import("@updatenight/db");
	const rows = (await Entry.find({
		_id: { $in: items.map((item) => item.entryId) },
		status: "published",
	})
		.select(ENTRY_LIST_FIELDS)
		.lean()) as unknown as ListedRow[];
	const [makers, components, withStats] = await Promise.all([
		entryBrandsOf(rows),
		withComponentLibraries(rows.filter((row) => row.kind === "component")),
		withLibraryStats(rows),
	]);
	const componentById = new Map(
		components.map((row) => [String(row._id), row])
	);
	const listed = withStats.map(
		(row) => componentById.get(String(row._id)) ?? row
	);
	return new Map(
		withEntryBrandsFrom(listed, makers).map((row) => [String(row._id), row])
	);
}

const NAMELESS_OWNER = "Update Night member";

// Who shared the stack, as far as the public may know: the name of the
// profile (or of the account), and the handle only while the profile is
// public. Never the email, the account id or the account picture.
async function stackOwner(ownerId: string): Promise<SharedStackOwner> {
	const { BuilderProfile, User } = await import("@updatenight/db");
	const [profile, account] = await Promise.all([
		BuilderProfile.findOne({ userId: ownerId })
			.select("handle displayName isPublic")
			.lean<{
				displayName?: string;
				handle?: string;
				isPublic?: boolean;
			} | null>(),
		// An owner id that is not an account id has no account to name.
		User.base.isValidObjectId(ownerId)
			? User.findById(ownerId).select("name").lean<{ name?: string } | null>()
			: null,
	]);
	return ownerFrom(profile, account);
}

/** A stack owner's profile, as far as the owner line reads it. */
export interface OwnerProfileRow {
	displayName?: string;
	handle?: string;
	isPublic?: boolean;
}

/**
 * Who shared a stack, from the owner's profile and account: the name of the
 * profile (or of the account), and the handle only while the profile is
 * public.
 */
export function ownerFrom(
	profile: OwnerProfileRow | null | undefined,
	account: { name?: string } | null | undefined
): SharedStackOwner {
	const name =
		profile?.displayName?.trim() || account?.name?.trim() || NAMELESS_OWNER;
	return profile?.isPublic && profile.handle
		? { handle: profile.handle, name }
		: { name };
}

/** A stored stack as its public page reads it, with its entries and owner. */
async function stackView(
	stack: StoredStack,
	owner: SharedStackOwner,
	mine: boolean
): Promise<SharedStackView> {
	const entries = await listedEntries(stack.items);
	return {
		createdAt: new Date(stack.createdAt).toISOString(),
		description: stack.description ?? "",
		id: stack.publicId,
		items: stack.items.map((item) => {
			const entryId = String(item.entryId);
			const entry = entries.get(entryId);
			return {
				...(entry ? { entry } : {}),
				entryId,
				href: item.href,
				kind: item.kind,
				name: item.name,
				tagline: item.tagline ?? "",
			};
		}),
		listed: stack.listed === true,
		mine,
		owner,
		title: stack.title,
		updatedAt: new Date(stack.updatedAt).toISOString(),
	};
}

/**
 * A shared stack as its public page reads it, or null when there is none
 * under this id. `viewerId` is the signed-in reader, only to say whether the
 * stack is theirs. A known stack is read from its definition in code.
 */
export async function readSharedStack(
	publicId: string,
	viewerId: string | null
): Promise<SharedStackView | null> {
	if (!isSharedStackId(publicId)) {
		return null;
	}
	const definition = knownStackDefinition(publicId);
	if (definition) {
		const [known] = await resolveKnownStacks([definition]);
		if (!known) {
			return null;
		}
		const view = await stackView(
			known.stack,
			{ name: definition.person.name },
			false
		);
		return { ...view, known: known.info };
	}
	const { SharedStack } = await import("@updatenight/db");
	const stack = await SharedStack.findOne({
		publicId,
	}).lean<StoredStack | null>();
	if (!stack) {
		return null;
	}
	const owner = await stackOwner(stack.ownerId);
	return stackView(
		stack,
		owner,
		viewerId !== null && viewerId === stack.ownerId
	);
}
