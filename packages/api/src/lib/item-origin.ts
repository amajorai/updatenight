import {
	AUTO_SOURCE_KINDS,
	type ItemOrigin,
	originOfSourceKind,
} from "@updatenight/types/origin";

/** A stored entry or story as read: `source` only when the query read it. */
interface SourcedRow {
	source?: { kind?: string | null } | null;
}

/**
 * Swaps the internal `source` of a read entry or story for its public
 * `origin` ("curated" or "auto"). `source` is never sent. A row whose query
 * did not read `source` is answered without an origin.
 */
export function withOrigin<Row extends object>(
	row: Row
): Omit<Row, "source"> & { origin?: ItemOrigin } {
	if (!("source" in row)) {
		return row;
	}
	const { source, ...rest } = row as Row & SourcedRow;
	return { ...rest, origin: originOfSourceKind(source?.kind) } as Omit<
		Row,
		"source"
	> & { origin?: ItemOrigin };
}

/** The `origin` query value of the public lists. */
export const ITEM_ORIGINS = ["curated", "auto"] as const;

/**
 * The query part that keeps only entries or stories of one origin. A stored
 * item with no source counts as curated, as `withOrigin` answers it.
 */
export function originFilter(
	origin: ItemOrigin | undefined
): Record<string, unknown> {
	if (origin === "auto") {
		return { "source.kind": { $in: [...AUTO_SOURCE_KINDS] } };
	}
	if (origin === "curated") {
		return { "source.kind": { $nin: [...AUTO_SOURCE_KINDS] } };
	}
	return {};
}
