/**
 * What the admin import of a library may write over an entry that is there
 * already. Text a person or the AI step wrote stays, as in the daily sync.
 */
import { isCapturedPreview } from "./captured-preview.ts";

type Values = Record<string, unknown>;

interface StoredEntry {
	source?: { kind?: unknown } | null;
}

/** Scraped fields an entry not made by an import only gets when it has none. */
const FILLED_WHEN_MISSING = [
	"tagline",
	"description",
	"docsUrl",
	"repoUrl",
	"componentPreview",
	"ogImage",
	"screenshots",
	"logo",
];

function isMissing(value: unknown): boolean {
	if (typeof value === "string") {
		return value.trim() === "";
	}
	return Array.isArray(value)
		? value.length === 0
		: value === undefined || value === null;
}

/** True for an entry an import or a sync made. */
function isImported(row: StoredEntry): boolean {
	return row.source?.kind === "component-library";
}

/**
 * The part of `scraped` to write over `row`. An imported entry gets all of
 * it, but no empty text for a stored one and no share picture for a photo of
 * the live demo. Any other entry only gets what it lacks.
 */
export function importPatch(row: StoredEntry, scraped: Values): Values {
	const stored = row as Values;
	const imported = isImported(row);
	return Object.fromEntries(
		Object.entries(scraped).filter(([key, value]) => {
			if (isMissing(value)) {
				return false;
			}
			if (imported) {
				return !(key === "componentPreview" && isCapturedPreview(stored[key]));
			}
			return FILLED_WHEN_MISSING.includes(key) && isMissing(stored[key]);
		})
	);
}
