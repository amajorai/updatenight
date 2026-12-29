import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { AgentPage } from "@/src/components/agents/agent-page";
import { ItemReplies } from "@/src/components/community/thread/item-replies";
import { EntryDetailClient } from "@/src/components/entry-detail-client";
import {
	ENTRY_SAVE,
	ENTRY_SHARE,
} from "@/src/components/entry-page/entry-header";
import { SavePopover } from "@/src/components/save-popover";
import { PageShare } from "@/src/components/share/page-share";
import { fetchAgent } from "@/src/lib/agents/fetch-agent";
import { agentPath } from "@/src/lib/agents/registry";
import { serverSaveStatus } from "@/src/lib/save-status-server";
import { entryMetadata } from "@/src/lib/seo/entry-metadata";
import { entryShareSubject } from "@/src/lib/share/subjects";
import { NOT_FOUND_METADATA } from "@/src/lib/site";

interface AgentPageProps {
	params: Promise<{ slug: string }>;
}

/** The same entry has a page under /tools, which stays the canonical one. */
export async function generateMetadata({
	params,
}: AgentPageProps): Promise<Metadata> {
	const entry = await fetchAgent((await params).slug);
	return entry ? entryMetadata("tool", entry) : NOT_FOUND_METADATA;
}

export default async function AgentDetailPage({ params }: AgentPageProps) {
	const entry = await fetchAgent((await params).slug);
	if (!entry) {
		notFound();
	}
	const status = await serverSaveStatus(entry._id);

	return (
		<>
			<EntryDetailClient hideBack kind={entry.kind} slug={entry.slug} />
			<AgentPage
				actions={[
					{
						id: "save",
						pin: true,
						node: (
							<SavePopover
								className={ENTRY_SAVE}
								entryId={entry._id}
								initialCollectionIds={status?.collectionIds}
								initialSaved={status?.saved}
								initialSaveId={status?.saveId}
								name={entry.name}
								size="md"
							/>
						),
					},
					{
						id: "share",
						label: "Share",
						node: (
							<PageShare
								count={{ kind: "tool", slug: entry.slug }}
								kind="tool"
								learnEntryId={String(entry._id)}
								path={agentPath(entry.slug)}
								studio={entryShareSubject("tool", entry)}
								tagline={entry.tagline}
								title={entry.name}
								triggerClassName={ENTRY_SHARE}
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
		</>
	);
}
