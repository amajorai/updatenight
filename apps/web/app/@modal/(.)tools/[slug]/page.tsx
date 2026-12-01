import { EntryModal } from "@/src/components/entry-page/entry-modal";

export default function InterceptedToolPage({
	params,
}: {
	params: Promise<{ slug: string }>;
}) {
	return <EntryModal kind="tool" params={params} />;
}
