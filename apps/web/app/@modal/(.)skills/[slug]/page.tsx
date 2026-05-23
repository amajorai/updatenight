import { notFound } from "next/navigation";
import { EntryDetailContent } from "@/src/components/entry-detail-content";
import { InterceptedModal } from "@/src/components/intercepted-modal";
import { fetchEntryDetail } from "@/src/lib/fetch-entry-detail";
import type { FullEntry } from "@/src/lib/fetch-entry-preview";

export default async function InterceptedSkillPage({
	params,
}: {
	params: Promise<{ slug: string }>;
}) {
	const { slug } = await params;
	const entry = await fetchEntryDetail("skill", slug);
	if (!entry) {
		notFound();
	}

	return (
		<InterceptedModal>
			<EntryDetailContent entry={entry as unknown as FullEntry} isDialog />
		</InterceptedModal>
	);
}
