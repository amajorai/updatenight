import { EntryAccountNote } from "@/src/components/entry-page/entry-account-note";
import type { EntryDetail } from "@/src/lib/fetch-entry-detail";
import { hasSessionCookie } from "@/src/lib/shell-viewer";

/** What an account does on this page, drawn with it so nothing moves later. */
export async function EntryAccountLine({
	entry,
}: {
	entry: Pick<EntryDetail, "_id" | "brand" | "name">;
}) {
	return (
		<EntryAccountNote
			brand={entry.brand && { name: entry.brand.name, slug: entry.brand.slug }}
			entryId={String(entry._id)}
			name={entry.name}
			signedInHint={await hasSessionCookie()}
		/>
	);
}
