import {
	EntryModal,
	entryModalMetadata,
} from "@/src/components/entry-page/entry-modal";

export function generateMetadata({
	params,
}: {
	params: Promise<{ slug: string }>;
}) {
	return entryModalMetadata("skill", params);
}

export default function InterceptedSkillPage({
	params,
}: {
	params: Promise<{ slug: string }>;
}) {
	return <EntryModal kind="skill" params={params} />;
}
