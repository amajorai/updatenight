import { zValidator } from "@hono/zod-validator";
import { isObjectId } from "@updatenight/db/object-id";
import {
	AUTO_CHECK_REPORTER,
	REPORT_STATUSES,
	REPORT_TARGETS,
	type ReportTarget,
} from "@updatenight/db/report-kinds";
import { Hono } from "hono";
import { z } from "zod";
import { hidePost, showPost } from "../lib/post-visibility.ts";
import {
	groupReports,
	type StoredReport,
	withPreviews,
} from "../lib/report-groups.ts";
import { hideTodo } from "../lib/todo-reports.ts";
import type { AppEnv } from "../types.ts";

/** Most reports read for one review page, and most targets shown. */
const MAX_REPORTS = 2000;
const MAX_GROUPS = 200;

const resolveSchema = z.object({
	targetType: z.enum(REPORT_TARGETS),
	targetId: z.string().min(1).max(64),
	action: z.enum(["dismiss", "resolve", "hide"]),
});

// Hides a reported post or reply (a reply is a post; an older "reply" report
// names it by the same id) and takes it off its parent's reply count. News
// stories and catalog entries are edited by hand, so they stay as they are.
async function hideTarget(
	targetType: ReportTarget,
	targetId: string
): Promise<boolean> {
	if (targetType === "todo") {
		return hideTodo(targetId);
	}
	if (
		!((targetType === "post" || targetType === "reply") && isObjectId(targetId))
	) {
		return false;
	}
	if (await hidePost(targetId)) {
		return true;
	}
	const { CommunityPost } = await import("@updatenight/db");
	return Boolean(await CommunityPost.exists({ _id: targetId }));
}

/**
 * Review of the reports people filed: the reports grouped by target, and
 * the dismiss, resolve and hide of one target's open reports. Mounted under
 * the admin router, which checks the admin role.
 */
const adminReports = new Hono<AppEnv>();

adminReports.get(
	"/reports",
	zValidator(
		"query",
		z.object({ status: z.enum(REPORT_STATUSES).default("open") })
	),
	async (c) => {
		const { status } = c.req.valid("query");
		const { Report } = await import("@updatenight/db");
		const rows = await Report.find({ status })
			// A post held again after an edit has its old report, changed now.
			.sort(status === "open" ? { updatedAt: -1 } : { createdAt: -1 })
			.limit(MAX_REPORTS)
			.lean<StoredReport[]>();
		const groups = groupReports(rows, status).slice(0, MAX_GROUPS);
		return c.json(await withPreviews(groups));
	}
);

adminReports.post(
	"/reports/resolve",
	zValidator("json", resolveSchema),
	async (c) => {
		const { AuditLog, Report } = await import("@updatenight/db");
		const user = c.get("user") as { id: string };
		const { action, targetId, targetType } = c.req.valid("json");
		const where = { targetType, targetId, status: "open" };
		const open = await Report.findOne(where)
			.select("postId")
			.lean<{ postId?: string | null } | null>();
		if (!open) {
			return c.json({ error: "No open reports for this target" }, 404);
		}
		const hidden =
			action === "hide" ? await hideTarget(targetType, targetId) : false;
		// Dismissing what the automatic check held shows the post again.
		const shown =
			action === "dismiss" &&
			Boolean(
				await Report.findOne({ ...where, reporterId: AUTO_CHECK_REPORTER })
					.select("_id")
					.lean()
			) &&
			(await showPost(targetId));
		const result = await Report.updateMany(where, {
			$set: {
				status: action === "dismiss" ? "dismissed" : "resolved",
				resolvedBy: user.id,
				resolvedAt: new Date(),
			},
		});
		await AuditLog.create({
			actorId: user.id,
			action: `report.${action}`,
			targetId: `${targetType}:${targetId}`,
			meta: {
				count: result.modifiedCount,
				hidden,
				postId: open.postId ?? null,
				...(shown ? { shown } : {}),
				targetId,
				targetType,
			},
		});
		return c.json({ ok: true, hidden });
	}
);

export { adminReports };
