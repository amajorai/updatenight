export type PostWriteRefusal =
	| "conflict"
	| "no_profile"
	| "project_not_found"
	| "too_many_writes"
	| "not_found"
	| "photo_not_found";

/** A post write the rules refuse. Nothing was written. */
export class PostWriteError extends Error {
	readonly reason: PostWriteRefusal;
	constructor(reason: PostWriteRefusal, message: string) {
		super(message);
		this.name = "PostWriteError";
		this.reason = reason;
	}
}

/** Said for a photo that is not the member's, or that a post already has. */
export const PHOTO_NOT_FOUND = "Attachment not found.";
