"use client";

import { useQuery } from "@tanstack/react-query";
import { useAdminKit } from "@updatenight/ui/components/admin/admin-kit";
import {
	AdminNotice,
	AdminPanel,
	AdminSection,
} from "@updatenight/ui/components/admin/admin-page";
import { StatusBadge } from "@updatenight/ui/components/badge";
import { Button } from "@updatenight/ui/components/button";
import { LocalTime } from "@updatenight/ui/components/time-zone";
import { errorMessage } from "@updatenight/ui/lib/admin/action-result";
import {
	type AutoScrapeApi,
	type AutoScrapeCandidate,
	type AutoScrapeRun,
	type AutoScrapeStatus,
	CANDIDATE_STATE_BADGE,
	CANDIDATE_STATE_LABELS,
	runSummary,
	SOURCE_LABELS,
	signalLabel,
	TRIGGER_LABELS,
} from "@updatenight/ui/lib/admin/auto-scrape";
import { jobStatusBadge } from "@updatenight/ui/lib/admin/scrape";
import { useState } from "react";

const AUTO_SCRAPE_KEY = ["admin", "auto-scrape"] as const;
/** While a run is going, the section reads its progress this often. */
const RUNNING_REFRESH_MS = 10_000;
const SHOWN_VIDEO_TITLES = 2;

function StatusNotices({ status }: { status: AutoScrapeStatus }) {
	const { ai, configError, settings } = status;
	return (
		<div className="flex flex-col gap-2">
			{configError && (
				<AdminNotice tone="warning">
					A setting is wrong, nothing runs until it is fixed: {configError}
				</AdminNotice>
			)}
			{settings?.enabled ? (
				<AdminNotice tone="success">
					On: a run every {settings.intervalHours} hours.
					{status.nextRunAt && (
						<>
							{" "}
							Next run{" "}
							<LocalTime format="shortDateTime" value={status.nextRunAt} />.
						</>
					)}
				</AdminNotice>
			) : (
				!configError && (
					<AdminNotice>
						Off: it runs on its own once AUTO_SCRAPE_ENABLED=true is set on the
						server. Run now works either way.
					</AdminNotice>
				)
			)}
			{!ai.ready && (
				<AdminNotice tone="warning">
					The AI steps cannot run on this server:{" "}
					{ai.error ??
						"no Claude login here. Set AI_BACKEND=opencode with OPENCODE_API_KEY."}
				</AdminNotice>
			)}
		</div>
	);
}

function RunRow({ run }: { run: AutoScrapeRun }) {
	const errors = [...run.errors, ...run.feedErrors];
	return (
		<li className="flex flex-col gap-1 py-3 text-sm first:pt-0 last:pb-0">
			<div className="flex flex-wrap items-center gap-2">
				<StatusBadge className="capitalize" state={jobStatusBadge(run.status)}>
					{run.status}
				</StatusBadge>
				<span className="text-foreground/60 tabular-nums">
					<LocalTime format="shortDateTime" value={run.createdAt} />
				</span>
				<span className="text-foreground/60">
					{TRIGGER_LABELS[run.trigger ?? ""] ?? run.trigger}
				</span>
			</div>
			<p className="text-foreground">{runSummary(run)}</p>
			{errors.length > 0 && (
				<p className="text-destructive text-xs" title={errors.join("\n")}>
					{errors[0]}
					{errors.length > 1 && ` (and ${errors.length - 1} more)`}
				</p>
			)}
		</li>
	);
}

function CandidateRow({ candidate }: { candidate: AutoScrapeCandidate }) {
	return (
		<li className="grid gap-2 py-3 text-sm first:pt-0 last:pb-0 sm:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)_minmax(0,1.6fr)] sm:gap-4">
			<div className="min-w-0">
				<a
					className="font-medium text-foreground underline-offset-4 hover:underline"
					href={candidate.url}
					rel="noopener noreferrer"
					target="_blank"
				>
					{candidate.name}
				</a>
				<p className="truncate text-foreground/60 text-xs">
					{[
						candidate.owner,
						SOURCE_LABELS[candidate.source] ?? candidate.source,
						signalLabel(candidate),
					]
						.filter(Boolean)
						.join(" · ")}
				</p>
			</div>
			<div className="flex flex-col items-start gap-1">
				<StatusBadge state={CANDIDATE_STATE_BADGE[candidate.state]}>
					{CANDIDATE_STATE_LABELS[candidate.state]}
				</StatusBadge>
				{candidate.checks > 0 && (
					<span className="text-foreground/60 text-xs tabular-nums">
						{candidate.videosFound} videos · {candidate.channels} channels
						{candidate.roundupVideos > 0 &&
							` · ${candidate.roundupVideos} from roundups`}
					</span>
				)}
			</div>
			<ul className="min-w-0 space-y-0.5 text-foreground/70 text-xs">
				{candidate.videos.slice(0, SHOWN_VIDEO_TITLES).map((video) => (
					<li className="truncate" key={video.id}>
						<a
							className="underline-offset-4 hover:underline"
							href={`https://www.youtube.com/watch?v=${encodeURIComponent(video.id)}`}
							rel="noopener noreferrer"
							target="_blank"
						>
							{video.title}
						</a>
						{video.channelName && (
							<span className="text-foreground/60"> · {video.channelName}</span>
						)}
					</li>
				))}
				{candidate.lastError && (
					<li className="text-destructive">{candidate.lastError}</li>
				)}
			</ul>
		</li>
	);
}

function runLabel(running: boolean, starting: boolean): string {
	if (running) {
		return "Running…";
	}
	return starting ? "Starting…" : "Run now";
}

function describe(status: AutoScrapeStatus | undefined) {
	const settings = status?.settings;
	if (!settings) {
		return "Reads news feeds and the trending tool lists, and keeps a trending tool only when people make YouTube videos about it.";
	}
	return `Reads ${settings.feeds.length} news feeds and the GitHub trending and Show HN lists. A trending tool is added only when YouTube has ${settings.minVideos} videos about it from ${settings.minChannels} different channels in the last 30 days; until then it is checked again each run for ${settings.candidateDays} days.`;
}

export function AutoScrapeSection({ api }: { api: AutoScrapeApi }) {
	const { notify } = useAdminKit();
	const [starting, setStarting] = useState(false);
	const { data, error, isFetching, refetch } = useQuery({
		queryFn: () => api.status(),
		queryKey: AUTO_SCRAPE_KEY,
		refetchInterval: (query) =>
			query.state.data?.runs[0]?.status === "running"
				? RUNNING_REFRESH_MS
				: false,
	});

	async function runNow() {
		setStarting(true);
		try {
			await api.run();
			notify.success("Run started. It takes a few minutes.");
			await refetch();
		} catch (failure) {
			notify.error(errorMessage(failure, "The run did not start"));
		} finally {
			setStarting(false);
		}
	}

	const running = data?.runs[0]?.status === "running";
	return (
		<AdminSection
			action={
				<>
					<Button
						disabled={isFetching}
						onClick={() => refetch()}
						size="sm"
						variant="secondary"
					>
						{isFetching ? "Loading…" : "Refresh"}
					</Button>
					<Button
						disabled={starting || running || !data}
						onClick={runNow}
						size="sm"
					>
						{runLabel(running, starting)}
					</Button>
				</>
			}
			description={describe(data)}
			title="Automatic scrape"
		>
			{error && (
				<AdminNotice tone="warning">
					{errorMessage(error, "Could not load the automatic scrape")}
				</AdminNotice>
			)}
			{data && <StatusNotices status={data} />}
			{data && (
				<div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,2fr)]">
					<AdminPanel>
						<p className="mb-3 font-medium text-foreground/60 text-xs">
							Recent runs
						</p>
						{data.runs.length === 0 ? (
							<p className="text-foreground/60 text-sm">No run yet</p>
						) : (
							<ul className="divide-y divide-foreground/[0.06]">
								{data.runs.map((run) => (
									<RunRow key={run.id} run={run} />
								))}
							</ul>
						)}
					</AdminPanel>
					<AdminPanel>
						<p className="mb-3 font-medium text-foreground/60 text-xs">
							Trending tools and their YouTube check
						</p>
						{data.candidates.length === 0 ? (
							<p className="text-foreground/60 text-sm">
								None yet: the first run fills this
							</p>
						) : (
							<ul className="divide-y divide-foreground/[0.06]">
								{data.candidates.map((candidate) => (
									<CandidateRow candidate={candidate} key={candidate.url} />
								))}
							</ul>
						)}
					</AdminPanel>
				</div>
			)}
		</AdminSection>
	);
}
