import { zValidator } from "@hono/zod-validator";
import { isDuplicateKeyError } from "@updatenight/db/duplicate-key";
import { isObjectId } from "@updatenight/db/object-id";
import { REPORT_REASONS, REPORT_TARGETS } from "@updatenight/db/report-kinds";
import { Hono } from "hono";
import { z } from "zod";
import { isListedTodo } from "../lib/todo-reports.ts";
import { requireUserMiddleware } from "../middleware/guards.ts";
import type { AppEnv } from "../types.ts";

/** Most reports one person may file or change in an hour. */
export const REPORTS_PER_HOUR = 30;
const HOUR_MS = 3_600_000;

export const reportInputSchema = z.object({
	// A reply is a post, so its report names it as a post. "reply" stays for
	// the reports filed before replies became posts.
	targetType: z.enum(REPORT_TARGETS),
	targetId: z.string().min(1).max(64),
	// The post a reply answers, kept with older reply reports.
	postId: z.string().min(1).max(64).optional(),
	reason: z.enum(REPORT_REASONS),
	note: z.string().trim().max(500).optional(),
});

type ReportInput = z.infer<typeof reportInputSchema>;

// The update of one person's report of one target: a repeat replaces the
// reason and the note and leaves the review status alone.
function reportUpdate(input: ReportInput) {
	const note = input.note ? input.note : undefined;
	const postId =
		input.targetType === "post" ? input.targetId : (input.postId ?? undefined);
	return {
		$set: {
			reason: input.reason,
			...(postId ? { postId } : {}),
			...(note ? { note } : {}),
		},
		...(note ? {} : { $unset: { note: "" } }),
		$setOnInsert: { status: "open" },
	};
}

/**
 * Reports of posts, replies, news stories, catalog entries and todo items,
 * filed by signed-in people. Admins review them under /admin/reports.
 */
const reports = new Hono<AppEnv>();

reports.post(
	"/",
	requireUserMiddleware(),
	zValidator("json", reportInputSchema),
	async (c) => {
		const user = c.get("user");
		if (!user) {
			return c.json({ error: "Unauthorized" }, 401);
		}
		const input = c.req.valid("json");
		const { CommunityPost, Report } = await import("@updatenight/db");
		const recent = await Report.countDocuments({
			reporterId: user.id,
			updatedAt: { $gte: new Date(Date.now() - HOUR_MS) },
		});
		if (recent >= REPORTS_PER_HOUR) {
			return c.json({ error: "Too many requests" }, 429);
		}
		if (input.targetType === "post" || input.targetType === "reply") {
			const post = isObjectId(input.targetId)
				? await CommunityPost.findById(input.targetId).select("_id").lean()
				: null;
			if (!post) {
				return c.json({ error: "Not found" }, 404);
			}
		}
		if (input.targetType === "todo" && !(await isListedTodo(input.targetId))) {
			return c.json({ error: "Not found" }, 404);
		}
		const filter = {
			reporterId: user.id,
			targetType: input.targetType,
			targetId: input.targetId,
		};
		const update = reportUpdate(input);
		try {
			const result = await Report.updateOne(filter, update, { upsert: true });
			if (result.upsertedCount > 0) {
				return c.json({ ok: true }, 201);
			}
		} catch (error) {
			// Two requests of the same person raced to insert: the other one
			// stored the report, so this one updates it.
			if (!isDuplicateKeyError(error)) {
				throw error;
			}
			await Report.updateOne(filter, update);
		}
		return c.json({ ok: true }, 200);
	}
);

export { reports };
