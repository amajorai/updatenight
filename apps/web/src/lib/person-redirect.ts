import { redirect } from "next/navigation";
import { personPagePath, personSheetOf, personTabOf } from "./person-page";

/**
 * A page asked for by a handle the person had before goes on to their page of
 * today. Not a permanent redirect: somebody else may take the old handle.
 */
export function redirectFromEarlierHandle(
	asked: string,
	profile: { handle: string },
	search: Record<string, string | string[] | undefined>
): void {
	if (asked.toLowerCase() === profile.handle) {
		return;
	}
	redirect(
		personPagePath(profile.handle, {
			sheet: personSheetOf(search.sheet),
			tab: personTabOf(search.tab),
		})
	);
}
