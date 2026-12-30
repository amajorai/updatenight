import type { BuildEvent } from "@updatenight/types";

/**
 * How and where an event takes place, as the facts of its page. An online
 * event also names the platform or room, when its host filled one in.
 */
export function eventPlaceFacts({
	location,
	mode,
}: Pick<BuildEvent, "location" | "mode">): [string, string][] {
	if (mode !== "online") {
		return [["Format", location]];
	}
	const online: [string, string] = ["Format", "Online"];
	return location ? [online, ["Location", location]] : [online];
}
