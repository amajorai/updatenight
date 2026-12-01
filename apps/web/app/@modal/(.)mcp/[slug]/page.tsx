import { EntryModal } from "@/src/components/entry-page/entry-modal";

export default function InterceptedMcpPage({
	params,
}: {
	params: Promise<{ slug: string }>;
}) {
	return <EntryModal kind="mcp" params={params} />;
}
