import {
	type EntryMetaEntry,
	EntryMeta as SharedEntryMeta,
} from "@updatenight/ui/components/entry-meta";
import Image from "next/image";

/** The shared entry meta line with publisher links, view counts and next/image logos. */
export function EntryMeta({ entry }: { entry: EntryMetaEntry }) {
	return (
		<SharedEntryMeta
			brandBasePath="/publishers"
			entry={entry}
			logoComponent={Image}
			showViews
		/>
	);
}
