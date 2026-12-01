const RE_NON_SLUG = /[^a-z0-9]+/g;
const RE_TRIM_DASHES = /^-+|-+$/g;

/** "My Tool!" to "my-tool": the slug the admin forms suggest from a name. */
export function slugify(text: string): string {
	return text
		.toLowerCase()
		.replace(RE_NON_SLUG, "-")
		.replace(RE_TRIM_DASHES, "");
}
