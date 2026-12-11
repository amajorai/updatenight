import {
	type SharedStackOwner,
	STACK_CARD_LOGOS,
	STACK_DIRECTORY_PAGE,
	type StackCard,
	type StackCardLogo,
	type StackDirectory,
} from "@updatenight/types/stack";
import { withEntryBrands } from "./entry-brands.ts";
import { type KnownCatalogRow, resolveKnownStacks } from "./known-stacks.ts";
import { KNOWN_STACKS } from "./known-stacks-data.ts";
import {
	type OwnerProfileRow,
	ownerFrom,
	type StoredStack,
} from "./shared-stacks.ts";

/**
 * The Stacks directory: the known stacks first, then the stacks people chose
 * to list, last changed first. Only what each stack's own page shows is
 * answered: no stack that was shared as a link only, and of the owner only
 * the name and the public handle.
 */

const GITHUB_OWNER = /^https:\/\/github\.com\/([\w.-]+)/i;

interface LogoRow {
	brand?: { logo?: string };
	logo?: string;
	name: string;
	repoUrl?: string;
}

const https = (value: string | undefined) => {
	const trimmed = value?.trim() ?? "";
	return trimmed.startsWith("https://") ? trimmed : undefined;
};

// An entry's small logo in the order the cards use: its maker's logo, its
// own, then the avatar of its GitHub owner. None draws the letter tile.
function logoOf(row: LogoRow): StackCardLogo {
	const owner = GITHUB_OWNER.exec(row.repoUrl ?? "")?.[1];
	const logo =
		https(row.brand?.logo) ??
		https(row.logo) ??
		(owner
			? `https://github.com/${encodeURIComponent(owner)}.png?size=64`
			: undefined);
	return logo ? { logo, name: row.name } : { name: row.name };
}

async function knownCards(): Promise<StackCard[]> {
	const resolved = await resolveKnownStacks(KNOWN_STACKS);
	const firstRows = resolved.flatMap((known) =>
		known.rows.slice(0, STACK_CARD_LOGOS)
	);
	const branded = await withEntryBrands<KnownCatalogRow>(firstRows);
	const logoById = new Map(
		branded.map((row) => [String(row._id), logoOf(row as LogoRow)])
	);
	return resolved.map(({ definition, info, rows, stack }) => {
		const logos: StackCardLogo[] = rows
			.slice(0, STACK_CARD_LOGOS)
			.map((row) => logoById.get(String(row._id)) ?? { name: row.name });
		for (const tool of info.elsewhere) {
			if (logos.length >= STACK_CARD_LOGOS) {
				break;
			}
			logos.push({ name: tool.name });
		}
		return {
			description: definition.description,
			id: definition.id,
			itemCount: definition.tools.length,
			known: definition.person,
			logos,
			owner: { name: definition.person.name },
			title: definition.title,
			updatedAt: stack.updatedAt.toISOString(),
		};
	});
}

// The owners of the listed stacks on one page: two queries for all of them.
async function ownersOf(
	ownerIds: readonly string[]
): Promise<Map<string, SharedStackOwner>> {
	const { BuilderProfile, User } = await import("@updatenight/db");
	const accountIds = ownerIds.filter((id) => User.base.isValidObjectId(id));
	const [profiles, accounts] = await Promise.all([
		BuilderProfile.find({ userId: { $in: ownerIds } })
			.select("userId handle displayName isPublic")
			.lean<(OwnerProfileRow & { userId: string })[]>(),
		accountIds.length > 0
			? User.find({ _id: { $in: accountIds } })
					.select("name")
					.lean<{ _id: unknown; name?: string }[]>()
			: [],
	]);
	const profileOf = new Map(profiles.map((row) => [String(row.userId), row]));
	const accountOf = new Map(accounts.map((row) => [String(row._id), row]));
	return new Map(
		ownerIds.map((id) => [id, ownerFrom(profileOf.get(id), accountOf.get(id))])
	);
}

async function communityCards(
	before: Date | undefined
): Promise<{ cards: StackCard[]; nextBefore?: string }> {
	const { Entry, SharedStack } = await import("@updatenight/db");
	const rows = (await SharedStack.find(
		before ? { listed: true, updatedAt: { $lt: before } } : { listed: true }
	)
		.sort({ updatedAt: -1 })
		.limit(STACK_DIRECTORY_PAGE + 1)
		.lean()) as unknown as StoredStack[];
	const page = rows.slice(0, STACK_DIRECTORY_PAGE);
	if (page.length === 0) {
		return { cards: [] };
	}
	const firstIds = [
		...new Set(
			page.flatMap((stack) =>
				stack.items
					.slice(0, STACK_CARD_LOGOS)
					.map((item) => String(item.entryId))
			)
		),
	];
	const [owners, entries] = await Promise.all([
		ownersOf([...new Set(page.map((stack) => stack.ownerId))]),
		Entry.find({ _id: { $in: firstIds }, status: "published" })
			.select("name logo brandId repoUrl")
			.lean() as unknown as Promise<
			(LogoRow & { _id: unknown; brandId?: unknown })[]
		>,
	]);
	const branded = await withEntryBrands(entries);
	const logoById = new Map(
		branded.map((row) => [String(row._id), logoOf(row as LogoRow)])
	);
	const cards = page.map((stack) => ({
		description: stack.description ?? "",
		id: stack.publicId,
		itemCount: stack.items.length,
		logos: stack.items
			.slice(0, STACK_CARD_LOGOS)
			.map((item) => logoById.get(String(item.entryId)) ?? { name: item.name }),
		owner: owners.get(stack.ownerId) ?? ownerFrom(null, null),
		title: stack.title,
		updatedAt: new Date(stack.updatedAt).toISOString(),
	}));
	const last = page.at(-1);
	return rows.length > STACK_DIRECTORY_PAGE && last
		? { cards, nextBefore: new Date(last.updatedAt).toISOString() }
		: { cards };
}

/**
 * One page of the Stacks directory. The first page holds the known stacks;
 * `before` reads the listed stacks changed before that time, and no known
 * stacks again.
 */
export async function readStackDirectory(
	before?: Date
): Promise<StackDirectory> {
	const [known, community] = await Promise.all([
		before ? Promise.resolve([]) : knownCards(),
		communityCards(before),
	]);
	return {
		community: community.cards,
		known,
		...(community.nextBefore ? { nextBefore: community.nextBefore } : {}),
	};
}
