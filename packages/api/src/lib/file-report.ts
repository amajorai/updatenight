import { isDuplicateKeyError } from "@updatenight/db/duplicate-key";
import type { ReportReason, ReportTarget } from "@updatenight/db/report-kinds";

/** Most reports one person may file or change in an hour. */
export const REPORTS_PER_HOUR = 30;
const HOUR_MS = 3_600_000;

/** The copy of a reported direct message (report.model.ts). */
export interface ReportedMessage {
	authorHandle: string;
	authorId: string;
	authorName: string;
	body: string;
	context: { body: string; byAuthor: boolean }[];
	sentAt: Date;
}

export interface ReportToFile {
	message?: ReportedMessage;
	note?: string;
	postId?: string;
	reason: ReportReason;
	targetId: string;
	targetType: ReportTarget;
}

/**
 * Whether a person filed as many reports this hour as they may. An admin who
 * closes a report changes it too, so a closed one counts by when it was filed.
 */
export async function overReportLimit(reporterId: string): Promise<boolean> {
	const { Report } = await import("@updatenight/db");
	const thisHour = { $gte: new Date(Date.now() - HOUR_MS) };
	const recent = await Report.countDocuments({
		$or: [{ createdAt: thisHour }, { status: "open", updatedAt: thisHour }],
		reporterId,
	});
	return recent >= REPORTS_PER_HOUR;
}

// The update of one person's report of one target: a repeat replaces the
// reason and the note, and opens a report again that an admin closed.
function reportUpdate(input: ReportToFile) {
	const note = input.note ? input.note : undefined;
	const postId =
		input.targetType === "post" ? input.targetId : (input.postId ?? undefined);
	return {
		$set: {
			reason: input.reason,
			status: "open",
			...(postId ? { postId } : {}),
			...(note ? { note } : {}),
			...(input.message ? { message: input.message } : {}),
		},
		$unset: { resolvedAt: "", resolvedBy: "", ...(note ? {} : { note: "" }) },
	};
}

/** Stores the report; true when it is new, false when it changed one. */
export async function fileReport(
	reporterId: string,
	input: ReportToFile
): Promise<boolean> {
	const { Report } = await import("@updatenight/db");
	const filter = {
		reporterId,
		targetType: input.targetType,
		targetId: input.targetId,
	};
	const update = reportUpdate(input);
	try {
		const result = await Report.updateOne(filter, update, { upsert: true });
		return result.upsertedCount > 0;
	} catch (error) {
		// Two requests of the same person raced to insert: the other one
		// stored the report, so this one updates it.
		if (!isDuplicateKeyError(error)) {
			throw error;
		}
		await Report.updateOne(filter, update);
		return false;
	}
}
