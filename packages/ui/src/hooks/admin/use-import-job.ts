"use client";

import { errorMessage } from "@updatenight/ui/lib/admin/action-result";
import type { ImportStart, JobStatus } from "@updatenight/ui/lib/admin/scrape";
import { useEffect, useState } from "react";

const POLL_MS = 2000;

/**
 * Tracks one import. `run` calls the import; a background job it returns is
 * polled through `poll` every two seconds until it is done or failed, a
 * finished import is shown as done at once.
 */
export function useImportJob(
	poll: (jobId: string) => Promise<JobStatus | null>
) {
	const [status, setStatus] = useState<JobStatus | null>(null);
	const [jobId, setJobId] = useState<string | null>(null);
	const [pending, setPending] = useState(false);

	useEffect(() => {
		if (!jobId) {
			return;
		}
		const id = setInterval(async () => {
			try {
				const next = await poll(jobId);
				if (!next) {
					return;
				}
				setStatus(next);
				if (next.status === "done" || next.status === "failed") {
					clearInterval(id);
				}
			} catch {
				// ignore transient poll errors
			}
		}, POLL_MS);
		return () => clearInterval(id);
	}, [jobId, poll]);

	const importing =
		pending || status?.status === "queued" || status?.status === "running";

	function start(started: ImportStart) {
		if ("jobId" in started) {
			setStatus({ status: "queued" });
			setJobId(started.jobId);
			return;
		}
		setJobId(null);
		setStatus({
			status: "done",
			extractedCount: started.imported,
			skipped: started.skipped,
			errors: started.errors,
		});
	}

	function fail(message: string) {
		setJobId(null);
		setStatus({ status: "failed", errors: [message] });
	}

	function clear() {
		setJobId(null);
		setStatus(null);
	}

	async function run(request: () => Promise<ImportStart>) {
		setPending(true);
		clear();
		try {
			start(await request());
		} catch (error) {
			fail(errorMessage(error, "Import failed"));
		} finally {
			setPending(false);
		}
	}

	return { clear, importing, run, start, status };
}
