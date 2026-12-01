import { notFound } from "next/navigation";
import { EntryPage } from "@/src/components/entry-page/entry-page";
import { InterceptedModal } from "@/src/components/intercepted-modal";
import { SavePopover } from "@/src/components/save-popover";
import { ViewTracker } from "@/src/components/view-tracker";
import { fetchEntryDetail } from "@/src/lib/fetch-entry-detail";

/**
 * A tool, skill or MCP server opened from a list: the same page as its own
 * address shows, inside the sheet.
 */
export async function EntryModal({
	kind,
	params,
}: {
	kind: "mcp" | "skill" | "tool";
	params: Promise<{ slug: string }>;
}) {
	const { slug } = await params;
	const entry = await fetchEntryDetail(kind, slug);
	if (!entry) {
		notFound();
	}

	return (
		<InterceptedModal label={entry.name}>
			<ViewTracker kind={entry.kind} slug={entry.slug} />
			<EntryPage
				actions={<SavePopover entryId={entry._id} size="md" />}
				entry={entry}
				kind={kind}
			/>
		</InterceptedModal>
	);
}
