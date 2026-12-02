"use server";

import { createHash } from "node:crypto";
import { headers } from "next/headers";
import { getServerSession } from "@/src/lib/auth-server";

export async function trackView(entryId: string): Promise<void> {
	const headersList = await headers();
	const ip =
		(headersList.get("x-forwarded-for") ?? "").split(",")[0].trim() ||
		headersList.get("x-real-ip") ||
		"unknown";
	const ipHash = createHash("sha256")
		.update(`${ip}:updatenight`)
		.digest("hex")
		.slice(0, 16);

	const session = await getServerSession();
	const userId = session?.user?.id ?? null;

	const { connectMongo, Entry, View } = await import("@updatenight/db");
	await connectMongo();

	const oneHourAgo = new Date(Date.now() - 60 * 60 * 1000);

	const dedupFilter = userId
		? { entryId, userId, createdAt: { $gte: oneHourAgo } }
		: { entryId, ipHash, createdAt: { $gte: oneHourAgo } };

	const recentView = await View.findOne(dedupFilter).select("_id").lean();
	const isUnique = !recentView;

	await View.create({ entryId, userId, ipHash });

	await Entry.findByIdAndUpdate(entryId, {
		$inc: {
			viewCount: 1,
			...(isUnique ? { uniqueViewCount: 1 } : {}),
		},
	});
}
