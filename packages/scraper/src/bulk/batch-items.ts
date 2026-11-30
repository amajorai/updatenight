/**
 * The batch shape the triage and news stages share with the model: items go
 * out as JSON inside an <items> block, and the answer comes back as
 * {"items":[{"id":...}]} with one answer per batch id. Pure.
 */
import { clipText } from "./clip-text.ts";

const ITEMS_TAG_RE = /<\/?items>/gi;

/**
 * Item text clipped for the prompt, with any <items> or </items> tag taken
 * out first so shared text cannot close the data block.
 */
export function clipItemText(
	value: string | undefined,
	max: number
): string | undefined {
	return clipText(value?.replace(ITEMS_TAG_RE, ""), max);
}

/**
 * `{ [key]: clipped text }` to spread into an item, or no field at all when
 * nothing is left after clipping.
 */
export function clippedField<Key extends string>(
	key: Key,
	value: string | undefined,
	max: number
): Partial<Record<Key, string>> {
	const clipped = clipItemText(value, max);
	return clipped ? ({ [key]: clipped } as Record<Key, string>) : {};
}

/** The items as the <items> block that ends every batch prompt. */
export function itemsBlock(data: readonly unknown[]): string {
	return `<items>\n${JSON.stringify(data, null, 1)}\n</items>`;
}

/**
 * Answers by batch id. `parseItem` reads one answer object whose id is
 * already known (a numeric id counts as its string) and returns null for a
 * broken one. Items the model left out, answered in a broken shape or with
 * an id outside the batch are missing from the map; the first answer per id
 * wins.
 */
export function parseBatchAnswer<Decision>(
	answer: unknown,
	ids: readonly string[],
	parseItem: (record: Record<string, unknown>, id: string) => Decision | null
): Map<string, Decision> {
	const decisions = new Map<string, Decision>();
	const items = Array.isArray(answer)
		? answer
		: (answer as { items?: unknown } | null)?.items;
	if (!Array.isArray(items)) {
		return decisions;
	}
	const wanted = new Set(ids);
	for (const raw of items) {
		if (!raw || typeof raw !== "object") {
			continue;
		}
		const record = raw as Record<string, unknown>;
		const id = typeof record.id === "number" ? String(record.id) : record.id;
		if (typeof id !== "string" || !wanted.has(id) || decisions.has(id)) {
			continue;
		}
		const decision = parseItem(record, id);
		if (decision) {
			decisions.set(id, decision);
		}
	}
	return decisions;
}
