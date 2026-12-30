import { redirect } from "next/navigation";
import { movedListPath } from "./follows";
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

/** The same for the lists of a person's followers and who they follow. */
export function redirectFromEarlierList(
	asked: string,
	today: string | undefined,
	list: "followers" | "following",
	page: number
): void {
	const path = movedListPath(asked, today, list, page);
	if (path) {
		redirect(path);
	}
}
