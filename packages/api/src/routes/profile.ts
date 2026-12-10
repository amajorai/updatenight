import { zValidator } from "@hono/zod-validator";
import { Hono } from "hono";
import { z } from "zod";
import { displayNameSchema } from "../lib/profile-name.ts";
import {
	admitWelcomeClose,
	PublicWriteLimitError,
} from "../lib/public-writes.ts";
import {
	deleteR2ObjectQuietly,
	newImageKey,
	openPublicR2Bucket,
	openR2Bucket,
	putR2File,
	readImageUpload,
} from "../lib/r2-storage.ts";
import { requireUserMiddleware } from "../middleware/guards.ts";
import type { AppEnv } from "../types.ts";

const profile = new Hono<AppEnv>();
profile.use("*", requireUserMiddleware());

const AVATAR_RULES = {
	maxBytes: 5 * 1024 * 1024,
	tooLarge: "File too large. Max 5MB",
	wrongType: "Invalid file type. Use JPEG, PNG, WebP, or GIF",
};

/**
 * The storage key of a stored avatar of this user, or null. The image field
 * can be set to any URL through the account API, so only a key inside the
 * folder of the user may ever be deleted.
 */
function ownAvatarKey(
	image: string | null | undefined,
	publicUrl: string,
	userId: string
): string | null {
	const prefix = `${publicUrl}/`;
	if (!image?.startsWith(prefix)) {
		return null;
	}
	const key = image.slice(prefix.length);
	return key.startsWith(`avatars/${userId}/`) ? key : null;
}

profile.patch(
	"/",
	zValidator("json", z.object({ name: displayNameSchema })),
	async (c) => {
		const user = c.get("user") as { id: string };
		const { User } = await import("@updatenight/db");
		const { name } = c.req.valid("json");
		const updated = await User.findByIdAndUpdate(
			user.id,
			{ name },
			{ new: true }
		)
			.select("-password")
			.lean();
		if (!updated) {
			return c.json({ error: "Not found" }, 404);
		}
		return c.json(updated);
	}
);

profile.post("/avatar", async (c) => {
	const user = c.get("user") as { id: string };
	const { env } = await import("@updatenight/env/server");

	const storage = openPublicR2Bucket(env);
	if (!storage) {
		return c.json({ error: "Storage not configured" }, 503);
	}

	const upload = readImageUpload(
		await c.req.formData(),
		"avatar",
		AVATAR_RULES
	);
	if ("error" in upload) {
		return c.json({ error: upload.error }, 400);
	}

	const { User } = await import("@updatenight/db");
	const existingUser = await User.findById(user.id).lean();

	const key = newImageKey(`avatars/${user.id}`, upload.file);
	const stored = await putR2File(
		storage,
		key,
		upload.file,
		"[profile] avatar upload"
	);
	if (!stored) {
		return c.json({ error: "Storage error" }, 502);
	}

	// Delete the old avatar if it is one of this user's stored files
	const oldKey = ownAvatarKey(
		(existingUser as { image?: string } | null)?.image,
		storage.publicUrl,
		user.id
	);
	if (oldKey) {
		await deleteR2ObjectQuietly(storage, oldKey);
	}

	const imageUrl = `${storage.publicUrl}/${key}`;
	const updated = await User.findByIdAndUpdate(
		user.id,
		{ image: imageUrl },
		{ new: true }
	)
		.select("-password")
		.lean();

	return c.json({ image: imageUrl, user: updated });
});

profile.delete("/avatar", async (c) => {
	const user = c.get("user") as { id: string };
	const { env } = await import("@updatenight/env/server");
	const { User } = await import("@updatenight/db");

	const existingUser = await User.findById(user.id).lean();
	const currentImage = (existingUser as { image?: string } | null)?.image;

	// Only delete from R2 if the image is one of this user's stored files
	const key = env.R2_PUBLIC_URL
		? ownAvatarKey(currentImage, env.R2_PUBLIC_URL, user.id)
		: null;
	const storage = key ? openR2Bucket(env) : null;
	if (key && storage) {
		await deleteR2ObjectQuietly(storage, key);
	}

	const updated = await User.findByIdAndUpdate(
		user.id,
		{ image: null },
		{ new: true }
	)
		.select("-password")
		.lean();

	return c.json({ user: updated });
});

// The signed-in account closed the welcome banner of the home feed, so the
// home page leaves it out on every device. The account comes from the
// session alone; the body is never read, so nobody can close it for another
// account. The first close is kept: calling it again changes nothing.
profile.post("/welcome-closed", async (c) => {
	const user = c.get("user") as { id: string };
	try {
		await admitWelcomeClose(user.id);
	} catch (error) {
		if (error instanceof PublicWriteLimitError) {
			return c.json({ error: "Too many requests" }, 429);
		}
		throw error;
	}
	const { User } = await import("@updatenight/db");
	await User.updateOne(
		{ _id: user.id, welcomeClosedAt: null },
		{ $set: { welcomeClosedAt: new Date() } }
	);
	return c.body(null, 204);
});

export { profile };
