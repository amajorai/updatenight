"use client";

import { usePathname, useSearchParams } from "next/navigation";
import { ItemActions } from "@/src/components/community/item-actions";
import { newsItemPath } from "@/src/lib/news";
import { useViewer } from "@/src/lib/use-viewer";

/**
 * Like and reply with their counts under a story of a news list. The bubble
 * opens the story's own page at its replies. A visitor who likes gets the
 * sign-in dialog and comes back to this list, filters included.
 */
export function NewsRowActions({ id }: { id: string }) {
	// The list is drawn without asking who reads it. Until the session is
	// known a like goes out, and the API's 401 opens the sign-in dialog.
	const { signedIn } = useViewer(true);
	const path = usePathname();
	const query = useSearchParams().toString();
	return (
		<ItemActions
			authenticated={signedIn}
			href={newsItemPath(id)}
			id={id}
			returnTo={query ? `${path}?${query}` : path}
			type="news"
		/>
	);
}
