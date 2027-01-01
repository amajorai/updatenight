import type {
	CommunityAuthor,
	CommunityPostKind,
	PostAttachment,
} from "./community.ts";

/** A photo of a version. */
export interface VersionPhoto extends PostAttachment {
	/**
	 * No post shows it any more, so the picture is not public: `url` is empty.
	 * Moderators get its address and no mark.
	 */
	gone?: true;
}

/** What a version of a post or reply said and showed. */
export interface PostVersionContent {
	/** Its photos, in order; empty when it had none. */
	attachments: VersionPhoto[];
	body: string;
	tags: string[];
	type: CommunityPostKind;
}

/** One version of a post or reply, as everyone who can open it sees it. */
export interface PostVersion {
	/** When it was written. */
	at: string;
	/** A moderator wrote it, not the author. */
	byModerator?: true;
	/** Null when only moderators can see what this version said. */
	content: PostVersionContent | null;
	/** Counts up from 0, the version first posted; some may be left out. */
	version: number;
}

/** The versions of a post or reply, newest first: the first one shows now. */
export interface PostHistory {
	/** Older versions in between were dropped, as a post keeps only so many. */
	dropped: boolean;
	versions: PostVersion[];
}

/** Why everyone but the moderators can not see a version. */
export type HiddenVersionReason =
	/** Replaced within minutes of posting: a quick fix. */
	| "quick"
	/** A moderator changed the post after it. */
	| "moderated"
	/** A moderator took this version out of the history. */
	| "removed";

/** One version as moderators see it: always with what it said. */
export interface StaffPostVersion extends PostVersion {
	content: PostVersionContent;
	/** The post shows this version now. */
	current: boolean;
	/** The name of who wrote it. */
	editor: string;
	hiddenFromPublic?: HiddenVersionReason;
}

/** The history of a post or reply for moderators, also once it is deleted. */
export interface StaffPostHistory {
	author: CommunityAuthor;
	dropped: boolean;
	state: "deleted" | "hidden" | "published";
	versions: StaffPostVersion[];
}
