import {
	DeleteObjectCommand,
	PutObjectCommand,
	S3Client,
} from "@aws-sdk/client-s3";
import { zValidator } from "@hono/zod-validator";
import { Hono } from "hono";
import { z } from "zod";
import { requireUserMiddleware } from "../middleware/guards.ts";
import type { AppEnv } from "../types.ts";

const profile = new Hono<AppEnv>();
profile.use("*", requireUserMiddleware());

const ALLOWED_TYPES = ["image/jpeg", "image/png", "image/webp", "image/gif"];
const MAX_SIZE = 5 * 1024 * 1024; // 5MB

profile.patch(
	"/",
	zValidator("json", z.object({ name: z.string().min(1).max(100) })),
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

	if (
		!(
			env.R2_ACCOUNT_ID &&
			env.R2_ACCESS_KEY_ID &&
			env.R2_SECRET_ACCESS_KEY &&
			env.R2_BUCKET &&
			env.R2_PUBLIC_URL
		)
	) {
		return c.json({ error: "Storage not configured" }, 503);
	}

	const formData = await c.req.formData();
	const file = formData.get("avatar");

	if (!(file instanceof File)) {
		return c.json({ error: "No file provided" }, 400);
	}
	if (!ALLOWED_TYPES.includes(file.type)) {
		return c.json(
			{ error: "Invalid file type. Use JPEG, PNG, WebP, or GIF" },
			400
		);
	}
	if (file.size > MAX_SIZE) {
		return c.json({ error: "File too large. Max 5MB" }, 400);
	}

	const { User } = await import("@updatenight/db");
	const existingUser = await User.findById(user.id).lean();

	const ext = file.type.split("/")[1].replace("jpeg", "jpg");
	const key = `avatars/${user.id}/${crypto.randomUUID()}.${ext}`;

	const s3 = new S3Client({
		region: "auto",
		endpoint: `https://${env.R2_ACCOUNT_ID}.r2.cloudflarestorage.com`,
		credentials: {
			accessKeyId: env.R2_ACCESS_KEY_ID,
			secretAccessKey: env.R2_SECRET_ACCESS_KEY,
		},
	});

	const bytes = await file.arrayBuffer();
	try {
		await s3.send(
			new PutObjectCommand({
				Bucket: env.R2_BUCKET,
				Key: key,
				Body: new Uint8Array(bytes),
				ContentType: file.type,
			})
		);
	} catch (err) {
		const msg = err instanceof Error ? err.message : "Storage error";
		return c.json({ error: msg }, 502);
	}

	// Delete old R2 avatar if it was stored in R2
	if (
		existingUser &&
		(existingUser as { image?: string }).image?.startsWith(env.R2_PUBLIC_URL)
	) {
		const oldUrl = (existingUser as { image?: string }).image as string;
		const oldKey = oldUrl.replace(`${env.R2_PUBLIC_URL}/`, "");
		try {
			await s3.send(
				new DeleteObjectCommand({ Bucket: env.R2_BUCKET, Key: oldKey })
			);
		} catch {
			// non-fatal
		}
	}

	const imageUrl = `${env.R2_PUBLIC_URL}/${key}`;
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

	// Only delete from R2 if the image is hosted there
	if (
		currentImage &&
		env.R2_PUBLIC_URL &&
		currentImage.startsWith(env.R2_PUBLIC_URL) &&
		env.R2_ACCOUNT_ID &&
		env.R2_ACCESS_KEY_ID &&
		env.R2_SECRET_ACCESS_KEY &&
		env.R2_BUCKET
	) {
		const key = currentImage.replace(`${env.R2_PUBLIC_URL}/`, "");
		const s3 = new S3Client({
			region: "auto",
			endpoint: `https://${env.R2_ACCOUNT_ID}.r2.cloudflarestorage.com`,
			credentials: {
				accessKeyId: env.R2_ACCESS_KEY_ID,
				secretAccessKey: env.R2_SECRET_ACCESS_KEY,
			},
		});
		try {
			await s3.send(
				new DeleteObjectCommand({ Bucket: env.R2_BUCKET, Key: key })
			);
		} catch {
			// non-fatal
		}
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

export { profile };
