import { EntryModal } from "@/src/components/entry-page/entry-modal";

export default function InterceptedSkillPage({
	params,
}: {
	params: Promise<{ slug: string }>;
}) {
	return <EntryModal kind="skill" params={params} />;
}
