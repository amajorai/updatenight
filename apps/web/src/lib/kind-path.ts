import { directoryHref, directoryTypeOfKind } from "@/src/lib/directory";

// Every catalog kind is listed on the one directory page, filtered by type.
// Entry pages keep their own paths (/tools/<slug>, /mcp/<slug> and so on).
export function kindListingPath(kind: string): string {
	return directoryHref({ type: directoryTypeOfKind(kind) });
}

export function categoryHref(kind: string, category: string): string {
	return directoryHref({ type: directoryTypeOfKind(kind), category });
}
