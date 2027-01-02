export interface Collection {
	_id: string;
	createdAt: Date;
	name: string;
	updatedAt: Date;
	userId: string;
}

export interface Save {
	_id: string;
	collectionIds: string[];
	createdAt: Date;
	entryId: string;
	note?: string;
	tags: string[];
	updatedAt: Date;
	userId: string;
}

/** What a person can save besides a catalog entry: a post or a news story. */
export type SavedItemType = "news" | "post";

/** A saved post or news story, as the Library lists it. */
export interface SavedItem {
	/** The name of the author of the post, or of the source of the story. */
	by: string;
	id: string;
	/** What the post is; left out for a news story. */
	kind?: "article" | "post" | "reply";
	postedAt: string;
	/** The words of the post as they were typed, or the summary of the story. */
	text: string;
	/** The title of the story or the article; a post has none. */
	title: string | null;
	type: SavedItemType;
}

/** One part of the saved posts and stories, the last saved first. */
export interface SavedItemsPage {
	items: SavedItem[];
	/** Where the next part starts; null when this was the last. */
	nextBefore: string | null;
	/** How many are saved in all; only with the first part. */
	total?: number;
}
