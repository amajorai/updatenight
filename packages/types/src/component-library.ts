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

export function isSafeComponentMediaUrl(value: string): boolean {
	try {
		return new URL(value).protocol === "https:";
	} catch {
		return false;
	}
}
