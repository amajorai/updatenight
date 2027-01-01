import type {
	CommunityPostKind,
	PostAttachment,
	PostVersionContent,
} from "@updatenight/types";
import { compareText, type TextPart } from "./text-diff";

/** A mark saved behind a backslash, or a saved mention (lib/post-mention.ts). */
const SAVED_MARKS =
	/\\([!-/:-@[-`{-~])|\[(@(?:\\.|[^\]\\\n]){1,80})\]\(user:\/\/[a-z0-9][a-z0-9_-]{0,38}\)/gi;
const ESCAPED = /\\(.)/g;

/** The text as its author wrote it: `5 * 3` and `@Name`. */
function writtenText(body: string): string {
	return body.replace(
		SAVED_MARKS,
		(_, mark?: string, mention = "") => mark ?? mention.replace(ESCAPED, "$1")
	);
}

/** A photo of a version, or one that the version before it had. */
export interface PhotoChange {
	/** What its description said and says, when that changed. */
	alt?: TextPart[];
	kind: TextPart["kind"];
	photo: PostAttachment;
}

/** What a version shows, with what is new and gone since the one before. */
export interface VersionChanges {
	body: TextPart[];
	photos: PhotoChange[];
	/** The same photos in another order. */
	photosMoved: boolean;
	tags: TextPart[];
	/** The kind of post it was before, when it changed. */
	typeBefore?: CommunityPostKind;
}

function tagChanges(before: string[], after: string[]): TextPart[] {
	return [
		...after.map(
			(text): TextPart => ({
				kind: before.includes(text) ? "same" : "added",
				text,
			})
		),
		...before
			.filter((tag) => !after.includes(tag))
			.map((text): TextPart => ({ kind: "removed", text })),
	];
}

function photoChanges(
	before: PostAttachment[],
	after: PostAttachment[]
): PhotoChange[] {
	const now = new Set(after.map(({ id }) => id));
	return [
		...after.map((photo): PhotoChange => {
			const old = before.find(({ id }) => id === photo.id);
			if (!old) {
				return { kind: "added", photo };
			}
			return {
				kind: "same",
				photo,
				...(old.alt !== photo.alt && { alt: compareText(old.alt, photo.alt) }),
			};
		}),
		...before
			.filter(({ id }) => !now.has(id))
			.map((photo): PhotoChange => ({ kind: "removed", photo })),
	];
}

function sharedOrder(photos: PostAttachment[], other: PostAttachment[]) {
	const ids = new Set(other.map(({ id }) => id));
	return photos.flatMap(({ id }) => (ids.has(id) ? [id] : [])).join();
}

/**
 * A version against the one before it. Without one (the first version, or a
 * version only moderators can read before it) nothing is marked.
 */
export function versionChanges(
	version: PostVersionContent,
	before: PostVersionContent | null | undefined
): VersionChanges {
	const old = before ?? version;
	return {
		body: compareText(writtenText(old.body), writtenText(version.body)),
		photos: photoChanges(old.attachments, version.attachments),
		photosMoved:
			sharedOrder(old.attachments, version.attachments) !==
			sharedOrder(version.attachments, old.attachments),
		tags: tagChanges(old.tags, version.tags),
		...(old.type !== version.type && { typeBefore: old.type }),
	};
}
