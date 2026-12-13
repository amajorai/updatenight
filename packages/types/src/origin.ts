/**
 * Where a catalog entry or a news story came from, as the public lists and
 * pages show it:
 * - "curated": picked by a person. The owner's shares on Discord and
 *   Telegram, his GitHub stars, the catalog store and everything added from
 *   the admin or approved from a request.
 * - "auto": found by Update Night's own automation (news feeds and the
 *   YouTube trending check), with no person choosing it.
 */
export type ItemOrigin = "curated" | "auto";

/** Source kinds that only the automation writes. */
export const AUTO_SOURCE_KINDS: readonly string[] = [
	"feed",
	"trending",
	"agent",
];

/** The origin of a stored item from its `source.kind`. */
export function originOfSourceKind(
	kind: string | null | undefined
): ItemOrigin {
	return kind && AUTO_SOURCE_KINDS.includes(kind) ? "auto" : "curated";
}
