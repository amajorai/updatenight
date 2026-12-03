const COMPONENT_SLUG_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

export function buildComponentEntrySlug(
	parentLibraryId: string,
	componentSlug: string
): string {
	return `${parentLibraryId}-${componentSlug}`;
}

export function getComponentLibraryHref(librarySlug: string): string {
	return `/libraries/${encodeURIComponent(librarySlug)}`;
}

export function getComponentPageHref(
	librarySlug: string,
	componentSlug: string
): string {
	return `${getComponentLibraryHref(librarySlug)}/${encodeURIComponent(componentSlug)}`;
}

export function isComponentSlug(value: string): boolean {
	return COMPONENT_SLUG_PATTERN.test(value);
}

/**
 * Social share cards: a title on a plain background, not a picture of the
 * component. A component with only one of these shows its name instead, and
 * the mixed components list does not count it as pictured.
 */
export const COMPONENT_SHARE_CARD_URL =
	/\/(api\/)?og(\/|\?|-|\.|$)|opengraph|docs-og|og-image|_mintlify\/api\/og|\/\/og\.|\/share\//i;

export function isSafeComponentMediaUrl(value: string): boolean {
	try {
		return new URL(value).protocol === "https:";
	} catch {
		return false;
	}
}
