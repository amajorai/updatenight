/**
 * Which post led a reader to its author's profile, so a follow there counts
 * for that post. Kept in the tab only, for ten minutes.
 */

const STORE_KEY = "un:via-post";
const KEEP_MS = 10 * 60_000;
const OBJECT_ID = /^[a-f\d]{24}$/i;
const PROFILE_PATH = /^\/people\/([\w-]{1,60})\/?$/;
const POST_PATH = /^\/posts\/([a-f\d]{24})\/?$/i;

export interface PostVia {
	at: number;
	handle: string;
	postId: string;
}

/** The handle of a profile address, null for any other page. */
export function profileHandleOf(pathname: string): string | null {
	return PROFILE_PATH.exec(pathname)?.[1] ?? null;
}

/** The id of a post's address, null for any other page. */
export function postIdOf(pathname: string): string | null {
	return POST_PATH.exec(pathname)?.[1] ?? null;
}

/** The post that led to this profile, when it did so just now. */
export function viaOf(
	stored: string | null,
	handle: string,
	now: number
): string | null {
	if (!stored) {
		return null;
	}
	try {
		const via = JSON.parse(stored) as Partial<PostVia> | null;
		const fresh =
			typeof via?.at === "number" && now >= via.at && now - via.at <= KEEP_MS;
		return fresh &&
			via.handle?.toLowerCase() === handle.toLowerCase() &&
			OBJECT_ID.test(via.postId ?? "")
			? (via.postId ?? null)
			: null;
	} catch {
		return null;
	}
}

export function rememberVia(postId: string, handle: string): void {
	try {
		const via: PostVia = { at: Date.now(), handle, postId };
		window.sessionStorage.setItem(STORE_KEY, JSON.stringify(via));
	} catch {
		// Storage is off: the follow counts, only not for the post.
	}
}

/** The API path that follows a person, with the post that led there. */
export function withVia(followPath: string, handle: string): string {
	let stored: string | null = null;
	try {
		stored = window.sessionStorage.getItem(STORE_KEY);
	} catch {
		// Storage is off.
	}
	const postId = viaOf(stored, handle, Date.now());
	return postId ? `${followPath}?via=${postId}` : followPath;
}
