import type { LibraryItemInput, StoredLibraryItem } from "./library-items.ts";

/**
 * A second save of a page that is saved already. What the person added this
 * time (tags, a note, a selection, a picture) joins the save that is there.
 * Its title, description, type and folder stay as they are.
 */

const TAG_COUNT_MAX = 30;
const TEXT_MAX = 10_000;

export type NotAddedPart = "image" | "note" | "selection" | "tags";

type MergedFields = Partial<
	Pick<StoredLibraryItem, "cover" | "imageUrl" | "note" | "selection" | "tags">
>;

export interface LibraryItemMerge {
	/** What the save has no room for. */
	notAdded: NotAddedPart[];
	/** The fields to write, or null when the save has all of it already. */
	set: MergedFields | null;
}

/** Both texts, the new one last. Null when they do not fit together. */
function joined(old: string, added: string): string | null {
	if (!added || old.includes(added)) {
		return old;
	}
	// A longer form of the old text takes its place: a save sent again after an edit.
	const both = added.includes(old) ? added : `${old}\n\n${added}`;
	return both.length > TEXT_MAX ? null : both;
}

export function mergeLibraryItem(
	item: StoredLibraryItem,
	input: LibraryItemInput
): LibraryItemMerge {
	const set: MergedFields = {};
	const notAdded: NotAddedPart[] = [];

	const oldTags = item.tags ?? [];
	const allTags = [...new Set([...oldTags, ...input.tags])];
	const tags = allTags.slice(0, Math.max(TAG_COUNT_MAX, oldTags.length));
	if (tags.length > oldTags.length) {
		set.tags = tags;
	}
	if (allTags.length > tags.length) {
		notAdded.push("tags");
	}

	// The extension writes the note of a link save itself ("Found on ...").
	const newNote = input.source === "context-link" ? "" : input.note;
	const texts = [
		["note", item.note ?? "", newNote],
		["selection", item.selection ?? "", input.selection ?? ""],
	] as const;
	for (const [field, old, added] of texts) {
		const both = joined(old, added);
		if (both === null) {
			notAdded.push(field);
		} else if (both !== old) {
			set[field] = both;
		}
	}

	if (input.imageUrl && input.imageUrl !== item.imageUrl) {
		if (item.imageUrl) {
			notAdded.push("image");
		} else {
			set.imageUrl = input.imageUrl;
			// The saved picture is what the list shows.
			set.cover = input.cover ?? input.imageUrl;
		}
	}

	return { notAdded, set: Object.keys(set).length > 0 ? set : null };
}
