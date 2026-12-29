import { isObjectId } from "@updatenight/db/object-id";
import { Hono } from "hono";
import { groupByPlace, type MapBuilder } from "../lib/community-map.ts";
import type { AppEnv } from "../types.ts";

// The world map of builders. Mounted at "/" by community.ts.
const community = new Hono<AppEnv>();

/** The most people one answer covers, the last changed profiles first. */
const MAX_BUILDERS = 2000;

/**
 * Only people who turned the map on, on a public profile, whose account
 * still exists and is not banned. The free-text location is never read.
 */
community.get("/map", async (c) => {
	const { BuilderProfile, User } = await import("@updatenight/db");
	const builders = await BuilderProfile.find({ isPublic: true, onMap: true })
		.sort({ updatedAt: -1 })
		.limit(MAX_BUILDERS)
		.select("userId handle displayName mapPlace")
		.lean<(MapBuilder & { userId: string })[]>();
	const accounts = await User.find({
		_id: { $in: builders.map(({ userId }) => userId).filter(isObjectId) },
		banned: { $ne: true },
	})
		.select("_id")
		.lean<{ _id: unknown }[]>();
	const allowed = new Set(accounts.map(({ _id }) => String(_id)));
	// Short, so a person who turns the map off is soon gone from it.
	c.header("Cache-Control", "public, max-age=60");
	return c.json(
		groupByPlace(builders.filter(({ userId }) => allowed.has(userId)))
	);
});

export { community as communityMapRoutes };
