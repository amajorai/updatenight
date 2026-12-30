import {
	EntryModal,
	entryModalMetadata,
} from "@/src/components/entry-page/entry-modal";

export function generateMetadata({
	params,
}: {
	params: Promise<{ slug: string }>;
}) {
	return entryModalMetadata("tool", params);
}

export default function InterceptedToolPage({
	params,
}: {
	params: Promise<{ slug: string }>;
}) {
	return <EntryModal kind="tool" params={params} />;
}
