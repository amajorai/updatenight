import type { BuilderProfileRecord } from "@updatenight/db";

/**
 * The community records anyone may see: published, with an owner whose
 * profile is public. Shared by the post, project and event routes.
 */
export const LISTED = { status: "published", ownerPublic: true } as const;

/** The posts that stand for a long-form article (lib/articles.ts). */
export const ARTICLE_POSTS = { article: { $ne: null } } as const;

/**
 * The user's public builder profile, or null when the user has none. The
 * write routes answer 409 without one; the message is theirs.
 */
export async function publicProfileOf(
	userId: string
): Promise<BuilderProfileRecord | null> {
	const { BuilderProfile } = await import("@updatenight/db");
	return BuilderProfile.findOne({
		userId,
		isPublic: true,
	}).lean<BuilderProfileRecord | null>();
}
