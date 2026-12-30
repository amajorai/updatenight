import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { ItemReplies } from "@/src/components/community/thread/item-replies";
import { ENTRY_SAVE } from "@/src/components/entry-page/entry-header";
import { EntryPage } from "@/src/components/entry-page/entry-page";
import { InterceptedModal } from "@/src/components/intercepted-modal";
import { SavePopover } from "@/src/components/save-popover";
import { ViewTracker } from "@/src/components/view-tracker";
import { fetchEntryDetail } from "@/src/lib/fetch-entry-detail";
import { entryMetadata } from "@/src/lib/seo/entry-metadata";
import { NOT_FOUND_METADATA } from "@/src/lib/site";

/** The sheet is a page of its own: the browser's tab and the chat name it. */
export async function entryModalMetadata(
	kind: "mcp" | "skill" | "tool",
	params: Promise<{ slug: string }>
): Promise<Metadata> {
	const entry = await fetchEntryDetail(kind, (await params).slug);
	return entry ? entryMetadata(kind, entry) : NOT_FOUND_METADATA;
}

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
				actions={[
					{
						id: "save",
						pin: true,
						node: (
							<SavePopover
								className={ENTRY_SAVE}
								entryId={entry._id}
								name={entry.name}
								size="md"
							/>
						),
					},
				]}
				entry={entry}
				kind={kind}
			>
				{/* The feed's reply button opens here, at the replies. */}
				<ItemReplies
					className="mt-14"
					id={String(entry._id)}
					itemType="entry"
					label={entry.name}
				/>
			</EntryPage>
		</InterceptedModal>
	);
}
