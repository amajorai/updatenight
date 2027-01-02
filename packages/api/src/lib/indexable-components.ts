import { openComponentsFilter } from "./open-components.ts";

/**
 * Which component pages search engines get. Most components came from a
 * library's own list with one line of text, and thousands of such pages
 * weigh the whole site down. So a component is listed in the sitemap, and
 * its page may be indexed, once it has all three: a text of its own, its
 * install command and its own preview. The pages themselves stay open.
 */

/** The shortest text that says something about a component. */
export const MIN_OWN_TEXT = 120;
/** How long the answer is kept in this process. */
const KEEP_MS = 60 * 60_000;

/** The fields of a component the rule reads. */
export interface ComponentParts {
	_id: unknown;
	componentPreview?: {
		demoId?: string | null;
		url?: string | null;
	} | null;
	description?: string | null;
	installSnippet?: string | null;
}

const SPACES = /\s+/g;

/** A text as compared with others: case and spacing make no difference. */
const textOf = (row: ComponentParts) =>
	(row.description ?? "").replace(SPACES, " ").trim().toLowerCase();

/** The values that only one of the rows has. */
function onlyOnce(values: string[]): Set<string> {
	const seen = new Set<string>();
	const once = new Set<string>();
	for (const value of values) {
		if (seen.has(value)) {
			once.delete(value);
		} else {
			seen.add(value);
			once.add(value);
		}
	}
	return once;
}

/** The ids, as text, of the components with their own text, code and preview. */
export function pickIndexable(rows: readonly ComponentParts[]): Set<string> {
	const ownTexts = onlyOnce(rows.map(textOf));
	const ownPictures = onlyOnce(
		rows.map((row) => row.componentPreview?.url ?? "")
	);
	const picked = rows.filter((row) => {
		const text = textOf(row);
		const { demoId, url } = row.componentPreview ?? {};
		return (
			text.length >= MIN_OWN_TEXT &&
			ownTexts.has(text) &&
			Boolean(row.installSnippet?.trim()) &&
			Boolean(demoId || (url && ownPictures.has(url)))
		);
	});
	return new Set(picked.map((row) => String(row._id)));
}

async function readNow(): Promise<Set<string>> {
	const { Entry } = await import("@updatenight/db");
	const rows = await Entry.find({
		...(await openComponentsFilter()),
		kind: "component",
		status: "published",
	})
		.select(
			"description installSnippet componentPreview.demoId componentPreview.url"
		)
		.lean<ComponentParts[]>();
	return pickIndexable(rows);
}

let known: { at: number; ids: Set<string> } | null = null;
let pending: Promise<Set<string>> | null = null;

/**
 * The components search engines get, by id. Every component is read for it,
 * so the answer is kept for an hour; `fresh` reads again, for a component
 * that was published a moment ago.
 */
export async function indexableComponents({
	fresh = false,
}: {
	fresh?: boolean;
} = {}): Promise<Set<string>> {
	if (!fresh && known && Date.now() - known.at < KEEP_MS) {
		return known.ids;
	}
	if (fresh || !pending) {
		const read = readNow()
			.then((ids) => {
				known = { at: Date.now(), ids };
				return ids;
			})
			.finally(() => {
				if (pending === read) {
					pending = null;
				}
			});
		pending = read;
	}
	return await pending;
}

/** Forgets the kept answer. For tests. */
export function resetIndexableComponents(): void {
	known = null;
	pending = null;
}
