import type { Context } from "hono";

/**
 * What a like request asks for: `{ "liked": true }` to like, false to take it
 * back. The same request sent twice then changes nothing the second time.
 * Older apps send no body: null, and the like turns into its opposite.
 */
export async function askedLike(c: Context): Promise<boolean | null> {
	const body: unknown = await c.req.json().catch(() => null);
	const liked =
		typeof body === "object" && body && "liked" in body ? body.liked : null;
	return typeof liked === "boolean" ? liked : null;
}

/** The change of `likedBy` that makes `userId` like it, or not. */
export function likeUpdate(like: boolean, userId: string) {
	return like
		? { $addToSet: { likedBy: userId } }
		: { $pull: { likedBy: userId } };
}
