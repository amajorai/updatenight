const KIND = /^[a-z][a-z-]{0,39}$/;
const OBJECT_ID = /^[a-f\d]{24}$/i;
const HANDLE = /^[\w-]{1,60}$/;
const DOTS = /^\.{1,2}$/;
const MAX_SLUG_LENGTH = 300;

/**
 * What the browser sends when somebody opens a page that counts its views,
 * or the author's profile from a post (`post-profile`).
 */
export type OpenedPage =
	| { id: string; kind: "news" | "post" }
	| { handle: string; id: string; kind: "post-profile" }
	| { kind: string; slug: string };

/** The API address that counts this open, or null when it names no page. */
export function viewPath(opened: unknown): string | null {
	if (typeof opened !== "object" || opened === null) {
		return null;
	}
	const { handle, id, kind, slug } = opened as Record<string, unknown>;
	if (typeof id === "string") {
		if (!OBJECT_ID.test(id)) {
			return null;
		}
		if (kind === "post") {
			return `/api/community/posts/${id}/view`;
		}
		if (kind === "post-profile") {
			return typeof handle === "string" && HANDLE.test(handle)
				? `/api/post-insights/${id}/profile-visit?handle=${handle}`
				: null;
		}
		return kind === "news" ? `/api/news/${id}/view` : null;
	}
	if (
		typeof kind !== "string" ||
		typeof slug !== "string" ||
		!KIND.test(kind) ||
		!slug ||
		slug.length > MAX_SLUG_LENGTH ||
		DOTS.test(slug)
	) {
		return null;
	}
	return `/api/entries/${kind}/${encodeURIComponent(slug)}/view`;
}
