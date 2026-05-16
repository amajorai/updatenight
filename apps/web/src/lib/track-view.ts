import { createHash } from "node:crypto";
import { createServerFn } from "@tanstack/react-start";
import { authMiddleware } from "@/middleware/auth";

export const trackView = createServerFn({ method: "POST" })
	.middleware([authMiddleware])
	.inputValidator((data: { entryId: string }) => data)
	.handler(async ({ data, context }) => {
		const { connectMongo, Entry, View } = await import("@updatenight/db");
		await connectMongo();

		const ip =
			(context.headers.get("x-forwarded-for") ?? "").split(",")[0].trim() ||
			context.headers.get("x-real-ip") ||
			"unknown";
		const ipHash = createHash("sha256")
			.update(`${ip}:updatenight`)
			.digest("hex")
			.slice(0, 16);

		const userId = context.session?.user?.id ?? null;
		const oneHourAgo = new Date(Date.now() - 60 * 60 * 1000);

		const dedupFilter = userId
			? { entryId: data.entryId, userId, createdAt: { $gte: oneHourAgo } }
			: { entryId: data.entryId, ipHash, createdAt: { $gte: oneHourAgo } };

		const recentView = await View.findOne(dedupFilter).select("_id").lean();
		const isUnique = !recentView;

		await View.create({ entryId: data.entryId, userId, ipHash });

		await Entry.findByIdAndUpdate(data.entryId, {
			$inc: {
				viewCount: 1,
				...(isUnique ? { uniqueViewCount: 1 } : {}),
			},
		});
	});
