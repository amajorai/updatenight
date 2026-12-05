/** True only for the exact value "1"; anything else, or nothing, is off. */
export function photosFlagOn(value: string | undefined): boolean {
	return value === "1";
}

/**
 * Photos on feed posts are off until the server half exists (an upload route
 * and an attachments field on posts). Set NEXT_PUBLIC_POST_PHOTOS=1 at build
 * time to show the Add photos button and take pasted or dropped pictures.
 * Next only inlines a literal process.env.NEXT_PUBLIC_* read, so it stays here.
 */
export const POST_PHOTOS_ENABLED = photosFlagOn(
	process.env.NEXT_PUBLIC_POST_PHOTOS
);
