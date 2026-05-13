import { createFileRoute } from "@tanstack/react-router";
import { createServerFn } from "@tanstack/react-start";
import { useEffect, useState } from "react";

const submitBulkIngest = createServerFn({ method: "POST" })
	.inputValidator((data: { text: string }) => data)
	.handler(async ({ data }) => {
		const { connectMongo, RawSource, ScrapeJob } = await import(
			"@updatenight/db"
		);
		await connectMongo();

		const urlRegex = /https?:\/\/[^\s<>"{}|\\^`[\]]+/g;
		const urls = [...new Set(data.text.match(urlRegex) ?? [])];

		const job = await ScrapeJob.create({
			status: "queued",
			sourceKind: "text-paste",
			inputSize: urls.length,
			extractedCount: 0,
			errors: [],
		});

		let added = 0;
		for (const url of urls) {
			const result = await RawSource.findOneAndUpdate(
				{ kind: "text-paste", url },
				{
					$setOnInsert: {
						kind: "text-paste",
						ref: job._id.toString(),
						url,
						processed: false,
					},
				},
				{ upsert: true, includeResultMetadata: true },
			);
			if (result?.lastErrorObject?.updatedExisting === false) added++;
		}

		const jobId = job._id.toString();
		// fire and forget — errors are tracked in ScrapeJob.errors
		import("@updatenight/scraper")
			.then(({ runJob }) => runJob(jobId))
			.catch(() => {});

		return { jobId, urlCount: urls.length, newCount: added };
	});

const getJobStatus = createServerFn({ method: "GET" })
	.inputValidator((data: { jobId: string }) => data)
	.handler(async ({ data }) => {
		const { connectMongo, ScrapeJob } = await import("@updatenight/db");
		await connectMongo();
		const rawJob = await ScrapeJob.findById(data.jobId).lean();
		if (!rawJob) return null;
		// biome-ignore lint/suspicious/noExplicitAny: mongoose lean type
		const job = rawJob as any;
		return {
			status: job.status as "queued" | "running" | "done" | "failed",
			extractedCount: job.extractedCount as number,
			errors: job.errors as string[],
		};
	});

export const Route = createFileRoute("/admin/ingest/bulk")({
	component: BulkIngest,
});

const URL_REGEX = /https?:\/\/[^\s<>"{}|\\^`[\]]+/g;

function extractUrls(text: string): string[] {
	return [...new Set(text.match(URL_REGEX) ?? [])];
}

type JobStatus = {
	status: "queued" | "running" | "done" | "failed";
	extractedCount?: number;
	errors?: string[];
};

function BulkIngest() {
	const [text, setText] = useState("");
	const [running, setRunning] = useState(false);
	const [error, setError] = useState<string | null>(null);
	const [jobId, setJobId] = useState<string | null>(null);
	const [jobStatus, setJobStatus] = useState<JobStatus | null>(null);

	const urls = extractUrls(text);

	useEffect(() => {
		if (!jobId) return;
		const intervalId = setInterval(async () => {
			try {
				const data = await getJobStatus({ data: { jobId } });
				if (!data) return;
				setJobStatus(data);
				if (data.status === "done" || data.status === "failed") {
					clearInterval(intervalId);
				}
			} catch {
				// ignore transient poll errors
			}
		}, 2000);
		return () => clearInterval(intervalId);
	}, [jobId]);

	async function handleSubmit(e: React.FormEvent) {
		e.preventDefault();
		if (!text.trim()) return;
		setRunning(true);
		setError(null);
		setJobId(null);
		setJobStatus(null);
		try {
			const result = await submitBulkIngest({ data: { text } });
			setJobId(result.jobId);
			setJobStatus({ status: "queued" });
			setText("");
		} catch (err) {
			setError(err instanceof Error ? err.message : "Request failed");
		} finally {
			setRunning(false);
		}
	}

	return (
		<div className="max-w-2xl">
			<h1 className="mb-2 font-medium text-foreground text-xl">
				Bulk text paste
			</h1>
			<p className="mb-6 font-medium text-xl text-foreground/40">
				Paste any text containing URLs. Each URL is extracted and queued for
				processing.
			</p>

			{error && (
				<div className="mb-4 rounded-md bg-red-500/10 p-4 text-red-400 text-sm">
					{error}
				</div>
			)}

			{jobStatus && (
				<div
					className={`mb-4 rounded-md p-4 text-sm ${
						jobStatus.status === "failed"
							? "bg-red-500/10 text-red-400"
							: jobStatus.status === "done"
								? "bg-emerald-500/10 text-emerald-400"
								: "bg-blue-500/10 text-blue-400"
					}`}
				>
					{jobStatus.status === "queued" && "Job queued — processing…"}
					{jobStatus.status === "running" && "Running…"}
					{jobStatus.status === "done" &&
						`Done. ${jobStatus.extractedCount ?? 0} new candidates extracted. Check scrape inbox.`}
					{jobStatus.status === "failed" && (
						<>
							<div>Job failed.</div>
							{(jobStatus.errors ?? []).length > 0 && (
								<ul className="mt-1 list-disc pl-4">
									{(jobStatus.errors ?? []).map((e) => (
										<li key={e}>{e}</li>
									))}
								</ul>
							)}
						</>
					)}
				</div>
			)}

			<form className="space-y-4" onSubmit={handleSubmit}>
				<textarea
					className="w-full resize-y rounded-md bg-foreground/5 px-4 py-3 text-sm text-foreground placeholder:text-foreground/30 focus:outline-none focus:ring-1 focus:ring-[#F5C518]/60"
					onChange={(e) => setText(e.target.value)}
					placeholder="Paste text with URLs here..."
					rows={12}
					value={text}
				/>

				{urls.length > 0 && (
					<div className="rounded-md bg-foreground/5 p-3">
						<p className="mb-2 text-foreground/50 text-xs">
							{urls.length} URL{urls.length !== 1 ? "s" : ""} detected
						</p>
						<ul className="space-y-1">
							{urls.map((url) => (
								<li
									key={url}
									className="truncate font-mono text-foreground/70 text-xs"
								>
									{url}
								</li>
							))}
						</ul>
					</div>
				)}

				<button
					className="rounded bg-[#F5C518] px-5 py-2.5 font-medium text-black text-sm transition-colors hover:bg-[#F5C518]/90 disabled:opacity-50"
					disabled={running || urls.length === 0}
					type="submit"
				>
					{running
						? "Submitting…"
						: `Run agent${urls.length > 0 ? ` (${urls.length} URLs)` : ""}`}
				</button>
			</form>
		</div>
	);
}
