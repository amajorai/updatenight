import { zValidator } from "@hono/zod-validator";
import {
	PUBLIC_REPORT_TARGETS,
	REPORT_REASONS,
} from "@updatenight/db/report-kinds";
import { Hono } from "hono";
import { z } from "zod";
import { fileReport, overReportLimit } from "../lib/file-report.ts";
import { isReportable } from "../lib/report-targets.ts";
import { requireUserMiddleware } from "../middleware/guards.ts";
import type { AppEnv } from "../types.ts";

export { REPORTS_PER_HOUR } from "../lib/file-report.ts";

export const reportInputSchema = z.object({
	// A reply is a post, so its report names it as a post. "reply" stays for
	// the reports filed before replies became posts.
	targetType: z.enum(PUBLIC_REPORT_TARGETS),
	targetId: z.string().min(1).max(64),
	// The post a reply answers, kept with older reply reports.
	postId: z.string().min(1).max(64).optional(),
	reason: z.enum(REPORT_REASONS),
	note: z.string().trim().max(500).optional(),
});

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
		if (await overReportLimit(user.id)) {
			return c.json({ error: "Too many requests" }, 429);
		}
		// One answer for all that the person cannot open, whatever the cause.
		if (!(await isReportable(input.targetType, input.targetId, user.id))) {
			return c.json({ error: "Not found" }, 404);
		}
		const created = await fileReport(user.id, input);
		return c.json({ ok: true }, created ? 201 : 200);
	}
);

export { reports };
