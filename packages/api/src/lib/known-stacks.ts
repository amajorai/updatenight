import type { CatalogEntryKind } from "@updatenight/types/entry";
import { entryPagePath } from "@updatenight/types/entry-path";
import type {
	KnownStackInfo,
	StackOffCatalogTool,
} from "@updatenight/types/stack";
import {
	KNOWN_STACKS,
	type KnownStackDefinition,
} from "./known-stacks-data.ts";
import type { StoredStack, StoredStackItem } from "./shared-stacks.ts";

const KNOWN_BY_ID = new Map(KNOWN_STACKS.map((stack) => [stack.id, stack]));

/** The known stack under this id, if there is one. */
export function knownStackDefinition(
	id: string
): KnownStackDefinition | undefined {
	return KNOWN_BY_ID.get(id);
}

/** A catalog entry of a known stack, as the lookup by slug reads it. */
export interface KnownCatalogRow {
	_id: unknown;
	brandId?: unknown;
	componentLibrarySlug?: string;
	componentSlug?: string;
	kind: CatalogEntryKind;
	logo?: string;
	name: string;
	repoUrl?: string;
	slug: string;
	tagline?: string;
}

/** A known stack read against the catalog of today. */
export interface ResolvedKnownStack {
	definition: KnownStackDefinition;
	info: KnownStackInfo;
	/** The catalog rows of its listed tools, in the stack's order. */
	rows: KnownCatalogRow[];
	stack: StoredStack;
}

const rowKey = (kind: string, slug: string) => `${kind}:${slug}`;

/**
 * The known stacks as shared stacks: each tool the catalog lists (published,
 * under the slug and kind named) becomes an item, and the rest are named
 * with a link to their own site. One catalog query for all of them.
 */
export async function resolveKnownStacks(
	definitions: readonly KnownStackDefinition[]
): Promise<ResolvedKnownStack[]> {
	const slugs = [
		...new Set(
			definitions.flatMap((definition) =>
				definition.tools.flatMap((tool) =>
					tool.entry ? [tool.entry.slug] : []
				)
			)
		),
	];
	const rowByKey = new Map<string, KnownCatalogRow>();
	if (slugs.length > 0) {
		const { Entry } = await import("@updatenight/db");
		const rows = (await Entry.find({
			slug: { $in: slugs },
			status: "published",
		})
			.select(
				"kind slug name tagline logo brandId repoUrl componentLibrarySlug componentSlug"
			)
			.lean()) as unknown as KnownCatalogRow[];
		for (const row of rows) {
			rowByKey.set(rowKey(row.kind, row.slug), row);
		}
	}
	return definitions.map((definition) => {
		const items: StoredStackItem[] = [];
		const rows: KnownCatalogRow[] = [];
		const elsewhere: StackOffCatalogTool[] = [];
		for (const tool of definition.tools) {
			const row = tool.entry
				? rowByKey.get(rowKey(tool.entry.kind, tool.entry.slug))
				: undefined;
			const href = row ? entryPagePath(row) : null;
			if (row && href) {
				rows.push(row);
				items.push({
					entryId: String(row._id),
					href,
					kind: row.kind,
					name: row.name,
					slug: row.slug,
					tagline: row.tagline ?? "",
				});
			} else {
				elsewhere.push({ name: tool.name, url: tool.url });
			}
		}
		const checked = new Date(`${definition.checkedAt}T00:00:00.000Z`);
		return {
			definition,
			info: {
				elsewhere,
				person: definition.person,
				sources: definition.sources,
			},
			rows,
			stack: {
				createdAt: checked,
				description: definition.description,
				items,
				listed: true,
				ownerId: "",
				publicId: definition.id,
				title: definition.title,
				updatedAt: checked,
			},
		};
	});
}
