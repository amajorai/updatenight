import {
	EntryModal,
	entryModalMetadata,
} from "@/src/components/entry-page/entry-modal";

export function generateMetadata({
	params,
}: {
	params: Promise<{ slug: string }>;
}) {
	return entryModalMetadata("mcp", params);
}

export default function InterceptedMcpPage({
	params,
}: {
	params: Promise<{ slug: string }>;
}) {
	return <EntryModal kind="mcp" params={params} />;
}
