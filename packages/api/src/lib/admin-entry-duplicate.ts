/** The answer to a create that repeats a listed entry. */
export function duplicateAnswer(same: {
	kind: string;
	name: string;
	slug: string;
	status: string;
}) {
	return {
		error: `This is already in the directory as "${same.name}" (${same.status}).`,
		entry: {
			kind: same.kind,
			name: same.name,
			slug: same.slug,
			status: same.status,
		},
	};
}
