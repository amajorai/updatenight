import { zValidator } from "@hono/zod-validator";
import { Hono } from "hono";
import { bodyLimit } from "hono/body-limit";
import { editOwnPost } from "../lib/community-post-edit.ts";
import { PHOTO_NOT_FOUND, PostWriteError } from "../lib/community-posts.ts";
import { postEditInputSchema } from "../lib/community-schemas.ts";
import {
	MAX_IMAGE_MEGABYTES,
	MAX_IMAGE_REQUEST_BYTES,
	readUploadedImage,
	storeImage,
} from "../lib/image-upload/image-upload.ts";
import { savePostUpload, takeBackUpload } from "../lib/post-photos.ts";
import { openPublicR2Bucket } from "../lib/r2-storage.ts";
import { requireUserMiddleware } from "../middleware/guards.ts";
import type { AppEnv } from "../types.ts";
import { publicProfileOf } from "./community-visibility.ts";
import { overWriteBudget, TOO_MANY_WRITES } from "./community-write-budget.ts";

// Photos of posts, and changes to a post by its author. Mounted at "/" by
// community.ts. A photo is uploaded first; the post then names it by its id
// (`attachments` of POST /feed and PATCH /posts/:postId).
const photos = new Hono<AppEnv>();

const PHOTOS_OFF = { error: "Photo uploads are not available." } as const;

photos.post(
	"/feed/attachments",
	requireUserMiddleware(),
	bodyLimit({
		maxSize: MAX_IMAGE_REQUEST_BYTES,
		onError: (c) =>
			c.json({ error: `Pick a photo up to ${MAX_IMAGE_MEGABYTES} MB.` }, 413),
	}),
	async (c) => {
		const user = c.get("user");
		if (!user) {
			return c.json({ error: "Unauthorized" }, 401);
		}
		const { env } = await import("@updatenight/env/server");
		if (env.POST_PHOTOS_ENABLED !== "true" || !openPublicR2Bucket(env)) {
			return c.json(PHOTOS_OFF, 503);
		}
		if (!(await publicProfileOf(user.id))) {
			return c.json({ error: "Create a public profile before posting." }, 409);
		}
		if (await overWriteBudget("upload", user.id)) {
			return c.json(TOO_MANY_WRITES, 429);
		}
		const form = await c.req.formData().catch(() => null);
		const read = await readUploadedImage(form?.get("file"));
		if ("error" in read) {
			return c.json({ error: read.error }, read.status);
		}
		const stored = await storeImage(
			env,
			`posts/${user.id}`,
			read.image,
			"[community] Post photo upload"
		);
		if (!stored) {
			return c.json(PHOTOS_OFF, 503);
		}
		return c.json(await savePostUpload(user.id, stored, read.image), 201);
	}
);

// Takes back a photo that is on no post.
photos.delete("/feed/attachments/:id", requireUserMiddleware(), async (c) => {
	const user = c.get("user");
	if (!user) {
		return c.json({ error: "Unauthorized" }, 401);
	}
	return (await takeBackUpload(user.id, c.req.param("id")))
		? c.body(null, 204)
		: c.json({ error: PHOTO_NOT_FOUND }, 404);
});

const REFUSALS = {
	conflict: 409,
	no_profile: 409,
	not_found: 404,
	photo_not_found: 400,
	project_not_found: 404,
	too_many_writes: 429,
} as const;

// Changes the words, tags and photos of the viewer's own post or reply.
photos.patch(
	"/posts/:postId",
	requireUserMiddleware(),
	zValidator("json", postEditInputSchema),
	async (c) => {
		const user = c.get("user");
		if (!user) {
			return c.json({ error: "Unauthorized" }, 401);
		}
		try {
			const post = await editOwnPost(
				user.id,
				c.req.param("postId"),
				c.req.valid("json")
			);
			return c.json({ post });
		} catch (error) {
			if (error instanceof PostWriteError) {
				return c.json({ error: error.message }, REFUSALS[error.reason]);
			}
			throw error;
		}
	}
);

export { photos as communityPhotoRoutes };
