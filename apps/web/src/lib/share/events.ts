import { SHARE_NETWORKS } from "./links";

/**
 * The pages whose shares are counted: catalog entries and publishers, the
 * listings a publisher can see a count for. The API keeps the same lists.
 */
export const SHARE_EVENT_KINDS = [
	"tool",
	"skill",
	"mcp",
	"library",
	"publisher",
] as const;

export type ShareEventKind = (typeof SHARE_EVENT_KINDS)[number];

/** Every network of the menu, plus the copied link and the phone's share sheet. */
export const SHARE_EVENT_NETWORKS = [
	...SHARE_NETWORKS,
	"copy",
	"native",
] as const;

export type ShareEventNetwork = (typeof SHARE_EVENT_NETWORKS)[number];

export interface ShareEvent {
	kind: ShareEventKind;
	network: ShareEventNetwork;
	slug: string;
}

const SLUG_PATTERN = /^[a-z0-9][a-z0-9._-]{0,199}$/i;

/** True for an event the API would take, so nothing else is sent. */
export function isShareEvent(value: unknown): value is ShareEvent {
	if (typeof value !== "object" || value === null) {
		return false;
	}
	const { kind, network, slug } = value as Record<string, unknown>;
	return (
		(SHARE_EVENT_KINDS as readonly unknown[]).includes(kind) &&
		(SHARE_EVENT_NETWORKS as readonly unknown[]).includes(network) &&
		typeof slug === "string" &&
		SLUG_PATTERN.test(slug)
	);
}
