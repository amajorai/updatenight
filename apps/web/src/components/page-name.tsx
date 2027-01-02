"use client";

import { SHARED_STACK_TITLE_MAX } from "@updatenight/types/stack";
import { Editable } from "@updatenight/ui/components/editable";
import { useRouter } from "next/navigation";
import { apiPatch } from "@/src/lib/api";
import { problemText } from "@/src/lib/api-error";

const KINDS = {
	project: {
		api: "/api/community/projects",
		label: "Project name",
		maxLength: 100,
	},
	stack: {
		api: "/api/stacks",
		label: "Stack name",
		maxLength: SHARED_STACK_TITLE_MAX,
	},
} as const;

/** The heading of a page for the person who owns it: a click renames it. */
export function PageName({
	id,
	kind,
	name,
}: {
	id: string;
	kind: keyof typeof KINDS;
	name: string;
}) {
	const router = useRouter();
	const { api, label, maxLength } = KINDS[kind];
	return (
		<Editable
			label={label}
			maxLength={maxLength}
			multiline
			onSave={async (title) => {
				try {
					await apiPatch(`${api}/${encodeURIComponent(id)}`, { title });
				} catch (error) {
					return problemText(error, "The name could not be saved. Try again.");
				}
				// The name also stands in the share texts and the tab.
				router.refresh();
				return true;
			}}
			value={name}
		/>
	);
}
