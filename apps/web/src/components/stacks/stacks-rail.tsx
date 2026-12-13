import { RailNote } from "@/src/components/community/rail-note";

/** The right column of All stacks and Your stack. */
export function StacksRail() {
	return (
		<RailNote
			href="/directory"
			linkLabel="Browse the directory"
			title="Find more tools"
		>
			Every tool, skill and MCP server in one place.
		</RailNote>
	);
}
