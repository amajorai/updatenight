"use client";

import { JOB_TYPE_LABELS } from "@updatenight/types/jobs";
import { StatusBadge } from "@updatenight/ui/components/badge";
import { LocalTime } from "@updatenight/ui/components/time-zone";
import type { BadgeState } from "@updatenight/ui/lib/badge-classes";
import Link from "next/link";
import { PANEL_ACTION } from "@/src/components/gallery/gallery-classes";
import { jobPath, jobPlace } from "@/src/lib/jobs";
import type { TeamJob } from "./jobs-api";

/** Where a job stands: listed, past its date, or closed by the team. */
type Standing = "closed" | "ended" | "open";

function standingOf(job: TeamJob): Standing {
	if (job.status === "closed") {
		return "closed";
	}
	return job.open ? "open" : "ended";
}

const STANDING_LABEL: Record<Standing, string> = {
	closed: "Closed",
	ended: "Ended",
	open: "Open",
};

const STANDING_STATE: Record<Standing, BadgeState> = {
	closed: "off",
	ended: "waiting",
	open: "good",
};

/** One job in the team's settings, with what an owner or admin can do. */
export function TeamJobRow({
	busy,
	canManage,
	canReopen,
	job,
	onDelete,
	onEdit,
	onStatus,
}: {
	busy: boolean;
	canManage: boolean;
	/** False at the limit of open jobs, or without a verified domain. */
	canReopen: boolean;
	job: TeamJob;
	onDelete: () => void;
	onEdit: () => void;
	onStatus: (status: TeamJob["status"]) => void;
}) {
	const standing = standingOf(job);
	return (
		<li
			className="flex flex-col gap-3 rounded-2xl bg-frame p-4 sm:p-5"
			data-testid="team-job"
		>
			<div className="flex min-w-0 items-start justify-between gap-3">
				<div className="min-w-0">
					<Link
						className="break-words rounded-sm font-medium text-[16px] text-foreground outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring"
						href={jobPath(job.slug)}
					>
						{job.title}
					</Link>
					<p className="mt-1 text-[13.5px] text-foreground/60">
						{jobPlace(job)} · {JOB_TYPE_LABELS[job.type]}
					</p>
					{standing !== "closed" && (
						<p className="mt-0.5 text-[13.5px] text-foreground/60">
							{standing === "open" ? "Listed until " : "Was listed until "}
							<LocalTime format="date" value={job.expiresAt} />
						</p>
					)}
				</div>
				<StatusBadge size="page" state={STANDING_STATE[standing]}>
					{STANDING_LABEL[standing]}
				</StatusBadge>
			</div>
			{canManage && (
				<div className="flex flex-wrap gap-2">
					<button
						className={PANEL_ACTION}
						disabled={busy}
						onClick={onEdit}
						type="button"
					>
						Edit
					</button>
					{standing !== "open" && (
						<button
							className={PANEL_ACTION}
							// An ended job still counts as open, so renewing takes no place.
							disabled={busy || !(canReopen || standing === "ended")}
							onClick={() => onStatus("open")}
							type="button"
						>
							{standing === "ended" ? "List again" : "Reopen"}
						</button>
					)}
					{standing !== "closed" && (
						<button
							className={PANEL_ACTION}
							disabled={busy}
							onClick={() => onStatus("closed")}
							type="button"
						>
							Close
						</button>
					)}
					<button
						className={PANEL_ACTION}
						disabled={busy}
						onClick={onDelete}
						type="button"
					>
						Delete
					</button>
				</div>
			)}
		</li>
	);
}
