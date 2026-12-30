import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { AgentPage } from "@/src/components/agents/agent-page";
import { ItemReplies } from "@/src/components/community/thread/item-replies";
import { ENTRY_SAVE } from "@/src/components/entry-page/entry-header";
import { InterceptedModal } from "@/src/components/intercepted-modal";
import { SavePopover } from "@/src/components/save-popover";
import { ViewTracker } from "@/src/components/view-tracker";
import { fetchAgent } from "@/src/lib/agents/fetch-agent";
import { entryMetadata } from "@/src/lib/seo/entry-metadata";
import { NOT_FOUND_METADATA } from "@/src/lib/site";

export async function generateMetadata({
	params,
}: {
	params: Promise<{ slug: string }>;
}): Promise<Metadata> {
	const entry = await fetchAgent((await params).slug);
	return entry ? entryMetadata("tool", entry) : NOT_FOUND_METADATA;
}

/** An agent opened from the directory: its page, inside the sheet. */
export default async function InterceptedAgentPage({
	params,
}: {
	params: Promise<{ slug: string }>;
}) {
	const entry = await fetchAgent((await params).slug);
	if (!entry) {
		notFound();
	}
	return (
		<InterceptedModal label={entry.name}>
			<ViewTracker kind={entry.kind} slug={entry.slug} />
			<AgentPage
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
			>
				<ItemReplies
					className="mt-14"
					id={String(entry._id)}
					itemType="entry"
					label={entry.name}
				/>
			</AgentPage>
		</InterceptedModal>
	);
}
