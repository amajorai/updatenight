import { zValidator } from "@hono/zod-validator";
import { usageSyncEnabled } from "@updatenight/config/usage";
import type { BuilderProfileRecord } from "@updatenight/db";
import { isObjectId } from "@updatenight/db/object-id";
import { serverSiteUrl } from "@updatenight/env/site";
import type { UsageDayRow } from "@updatenight/types/usage";
import { Hono } from "hono";
import {
	admitUsageWrite,
	PublicWriteLimitError,
} from "../lib/public-writes.ts";
import {
	leaderboardQuerySchema,
	mergeUsageRows,
	usageRowKey,
	usageSettingsSchema,
	usageSyncSchema,
} from "../lib/usage-schemas.ts";
import {
	type LeaderboardPerson,
	periodStart,
	rankLeaderboard,
	summarizeUsage,
	type UsageGroup,
} from "../lib/usage-stats.ts";
import { requireUserMiddleware } from "../middleware/guards.ts";
import type { AppEnv } from "../types.ts";

/**
 * Token usage: `un usage --sync` sends day totals, the profile shows them and
 * the leaderboard ranks the people who chose to be on it. Nothing is stored
 * or shown unless the owner turned usage sharing on in their account.
 */

export const USAGE_SYNC_COMMAND = "un usage --sync";
const ROW_FIELDS =
	"day tool model project inputTokens outputTokens cacheReadTokens cacheWriteTokens costUsd";
const TOO_MANY = { error: "Too many requests" } as const;

type Profile = Pick<
	BuilderProfileRecord,
	| "displayName"
	| "handle"
	| "isPublic"
	| "usageOnLeaderboard"
	| "usageSharing"
	| "userId"
>;
const PROFILE_FIELDS =
	"userId handle displayName isPublic usageSharing usageOnLeaderboard";

function settingsUrl(): string {
	return `${serverSiteUrl()}/account#token-usage`;
}

function profileUrl(profile: Profile | null): string | null {
	return profile?.isPublic
		? `${serverSiteUrl()}/people/${encodeURIComponent(profile.handle)}`
		: null;
}

function syncOff() {
	return {
		error: "usage-sync-off",
		message: `Turn on usage sharing at ${settingsUrl()} first.`,
	} as const;
}

async function ownProfile(userId: string): Promise<Profile | null> {
	const { BuilderProfile } = await import("@updatenight/db");
	return BuilderProfile.findOne({ userId })
		.select(PROFILE_FIELDS)
		.lean<Profile | null>();
}

async function storedRows(userId: string): Promise<UsageDayRow[]> {
	const { UsageDay } = await import("@updatenight/db");
	return UsageDay.find({ userId })
		.select(ROW_FIELDS)
		.lean<UsageDayRow[]>() as Promise<UsageDayRow[]>;
}

/** Rows without a computer hold "", or no field when they are older than it. */
const NO_DEVICE = ["", null];

/**
 * Makes the rows one computer has stored for `days` the rows of its sync. The
 * rows of the person's other computers stay. Rows without a computer come from
 * a CLI that sent no id yet; the first sync with an id takes their place, or
 * the same work would count twice.
 *
 * The new rows are written first and only then the ones the sync no longer has
 * go away, so a write that fails halfway never leaves a day empty.
 */
async function replaceDays(
	userId: string,
	device: string,
	days: string[],
	rows: UsageDayRow[]
): Promise<void> {
	const { UsageDay } = await import("@updatenight/db");
	const before = await UsageDay.find({
		userId,
		day: { $in: days },
		device: { $in: [device, ...NO_DEVICE] },
	})
		.select("device day tool model project")
		.lean<(UsageDayRow & { _id: unknown; device?: string | null })[]>();
	const updatedAt = new Date();
	await UsageDay.bulkWrite(
		rows.map(({ day, tool, model, project, ...totals }) => ({
			updateOne: {
				filter: {
					userId,
					device: device || { $in: NO_DEVICE },
					day,
					tool,
					model,
					project,
				},
				update: { $set: { ...totals, device, updatedAt } },
				upsert: true,
			},
		}))
	);
	const kept = new Set(rows.map(usageRowKey));
	const gone = before.filter(
		(row) => (row.device ?? "") !== device || !kept.has(usageRowKey(row))
	);
	if (gone.length > 0) {
		await UsageDay.deleteMany({
			userId,
			_id: { $in: gone.map((row) => row._id) },
		});
	}
}

/** The pictures of accounts by id; ids that are not ObjectIds have none. */
async function avatars(userIds: string[]): Promise<Map<string, string>> {
	const ids = userIds.filter(isObjectId);
	if (ids.length === 0) {
		return new Map();
	}
	const { User } = await import("@updatenight/db");
	const users = await User.find({ _id: { $in: ids } })
		.select("image")
		.lean<{ _id: unknown; image?: string | null }[]>();
	return new Map(
		users
			.filter((user) => user.image)
			.map((user) => [String(user._id), user.image as string])
	);
}

/** Runs the write budget; true when it is used up. */
async function overBudget(userId: string): Promise<boolean> {
	try {
		await admitUsageWrite(userId);
		return false;
	} catch (error) {
		if (error instanceof PublicWriteLimitError) {
			return true;
		}
		throw error;
	}
}

const usage = new Hono<AppEnv>();

// While the switch (USAGE_SYNC_ENABLED, packages/config/src/usage.ts) is off
// every usage route answers 404, as a route that does not exist would, and
// nothing behind it runs.
usage.use("*", async (c, next) => {
	if (!usageSyncEnabled(process.env)) {
		return c.json({ error: "Not found" }, 404);
	}
	await next();
});

// A sync replaces what its computer stored for every day it sends. Sharing is
// checked before the body, so a CLI with sharing off learns what to do first.
usage.post("/sync", requireUserMiddleware(), async (c) => {
	const user = c.get("user");
	if (!user) {
		return c.json({ error: "Unauthorized" }, 401);
	}
	const profile = await ownProfile(user.id);
	if (!profile?.usageSharing) {
		return c.json(syncOff(), 403);
	}
	if (await overBudget(user.id)) {
		return c.json(TOO_MANY, 429);
	}
	const body = await c.req.json().catch(() => null);
	const parsed = usageSyncSchema.safeParse(body);
	if (!parsed.success) {
		const issue = parsed.error.issues[0];
		return c.json(
			{
				error: "invalid-usage",
				message: issue
					? `${issue.path.join(".") || "body"}: ${issue.message}`
					: "Invalid usage body.",
			},
			400
		);
	}
	const rows = mergeUsageRows(parsed.data.rows);
	const days = [...new Set(rows.map((row) => row.day))];
	if (days.length > 0) {
		await replaceDays(user.id, parsed.data.device ?? "", days, rows);
	}
	return c.json({ profileUrl: profileUrl(profile), stored: rows.length });
});

usage.patch(
	"/settings",
	requireUserMiddleware(),
	zValidator("json", usageSettingsSchema),
	async (c) => {
		const user = c.get("user");
		if (!user) {
			return c.json({ error: "Unauthorized" }, 401);
		}
		if (await overBudget(user.id)) {
			return c.json(TOO_MANY, 429);
		}
		const profile = await ownProfile(user.id);
		if (!profile) {
			return c.json(
				{
					error: "no-profile",
					message: "Set up your public profile first.",
				},
				409
			);
		}
		const input = c.req.valid("json");
		const usageSharing = input.usageSharing ?? profile.usageSharing;
		if (input.usageOnLeaderboard && !usageSharing) {
			return c.json(syncOff(), 409);
		}
		// Without sharing there is nothing to rank, and turning sharing on
		// again later never puts anybody back on the leaderboard by itself.
		const usageOnLeaderboard =
			usageSharing && (input.usageOnLeaderboard ?? profile.usageOnLeaderboard);
		const { BuilderProfile, UsageDay } = await import("@updatenight/db");
		await BuilderProfile.updateOne(
			{ userId: user.id },
			{ $set: { usageOnLeaderboard, usageSharing } }
		);
		if (!usageSharing) {
			await UsageDay.deleteMany({ userId: user.id });
		}
		return c.json({ usageOnLeaderboard, usageSharing });
	}
);

usage.get("/me", requireUserMiddleware(), async (c) => {
	const user = c.get("user");
	if (!user) {
		return c.json({ error: "Unauthorized" }, 401);
	}
	const profile = await ownProfile(user.id);
	const rows = profile?.usageSharing ? await storedRows(user.id) : [];
	return c.json({
		command: USAGE_SYNC_COMMAND,
		profile: profile
			? { handle: profile.handle, isPublic: profile.isPublic }
			: null,
		profileUrl: profileUrl(profile),
		settings: {
			usageOnLeaderboard: Boolean(profile?.usageOnLeaderboard),
			usageSharing: Boolean(profile?.usageSharing),
		},
		summary: rows.length > 0 ? summarizeUsage(rows) : null,
	});
});

// A person's usage, public only while their profile is public and sharing is
// on. Anything else is answered as if there were no such person.
usage.get("/users/:handle", async (c) => {
	const handle = c.req.param("handle").toLowerCase();
	const { BuilderProfile } = await import("@updatenight/db");
	const profile = await BuilderProfile.findOne({
		handle,
		isPublic: true,
		usageSharing: true,
	})
		.select(PROFILE_FIELDS)
		.lean<Profile | null>();
	if (!profile) {
		return c.json({ error: "Not found" }, 404);
	}
	const [rows, pictures] = await Promise.all([
		storedRows(profile.userId),
		avatars([profile.userId]),
	]);
	return c.json({
		profile: {
			avatar: pictures.get(profile.userId) ?? null,
			handle: profile.handle,
			name: profile.displayName,
		},
		summary: rows.length > 0 ? summarizeUsage(rows) : null,
	});
});

usage.get(
	"/leaderboard",
	zValidator("query", leaderboardQuerySchema),
	async (c) => {
		const { limit, period, rank } = c.req.valid("query");
		const { BuilderProfile, UsageDay } = await import("@updatenight/db");
		const profiles = await BuilderProfile.find({
			isPublic: true,
			usageOnLeaderboard: true,
			usageSharing: true,
		})
			.select(PROFILE_FIELDS)
			.lean<Profile[]>();
		const ids = profiles.map((profile) => profile.userId);
		const since = periodStart(period);
		const [withRows, groups] =
			ids.length === 0
				? [[], []]
				: await Promise.all([
						UsageDay.distinct("userId", { userId: { $in: ids } }),
						UsageDay.aggregate<UsageGroup & { _id: unknown }>([
							{
								$match: {
									userId: { $in: ids },
									...(since ? { day: { $gte: since } } : {}),
								},
							},
							{
								$group: {
									_id: { tool: "$tool", userId: "$userId" },
									costUsd: { $sum: "$costUsd" },
									tokens: {
										$sum: {
											$add: [
												"$inputTokens",
												"$outputTokens",
												"$cacheReadTokens",
												"$cacheWriteTokens",
											],
										},
									},
								},
							},
							{
								$project: {
									costUsd: 1,
									tokens: 1,
									tool: "$_id.tool",
									userId: "$_id.userId",
								},
							},
						]),
					]);
		const people: LeaderboardPerson[] = profiles.map((profile) => ({
			avatar: null,
			handle: profile.handle,
			name: profile.displayName,
			userId: profile.userId,
		}));
		const items = rankLeaderboard(groups as UsageGroup[], people, rank, limit);
		// Pictures only for the people on this page of the board.
		const idOf = new Map(
			people.map((person) => [person.handle, person.userId])
		);
		const pictures = await avatars(
			items.map((item) => idOf.get(item.handle) ?? "")
		);
		return c.json({
			count: (withRows as string[]).length,
			items: items.map((item) => ({
				...item,
				avatar: pictures.get(idOf.get(item.handle) ?? "") ?? null,
			})),
			period,
			rank,
		});
	}
);

export { usage };
