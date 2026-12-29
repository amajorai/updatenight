/** True only for the exact value "1"; anything else, or nothing, is off. */
export function photosFlagOn(value: string | undefined): boolean {
	return value === "1";
}

/**
 * Adding photos to posts is off by default. Set NEXT_PUBLIC_POST_PHOTOS=1 at
 * build time to show the Add photos button and take pasted or dropped
 * pictures; the server takes them once POST_PHOTOS_ENABLED is "true" there.
 * Photos that posts already have show either way.
 * Next only inlines a literal process.env.NEXT_PUBLIC_* read, so it stays here.
 */
export const POST_PHOTOS_ENABLED = photosFlagOn(
	process.env.NEXT_PUBLIC_POST_PHOTOS
);
