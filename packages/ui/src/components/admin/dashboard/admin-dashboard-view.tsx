"use client";

import { useAdminKit } from "@updatenight/ui/components/admin/admin-kit";
import {
	ADMIN_PANEL_FILL,
	AdminNotice,
	AdminPage,
	AdminPageHeader,
	AdminSection,
} from "@updatenight/ui/components/admin/admin-page";
import { cn } from "@updatenight/ui/lib/utils";

export interface AdminDashboardJob {
	createdAt: string;
	errors: number;
	extractedCount: number;
	id: string;
	sourceKind: string;
	status: string;
}

/** Where the scrape pipeline stands; only some apps load it. */
export interface AdminDashboardPipeline {
	catalog: number;
	failed: number;
	ingested: number;
	news: number;
	skipped: number;
}

/** The counts the admin overview shows; each app loads them its own way. */
export interface AdminDashboardData {
	brandCount: number;
	candidates: Record<string, number>;
	entries: Record<string, number>;
	news: Record<string, number>;
	pipeline?: AdminDashboardPipeline;
	rawSources: { processed: number; unprocessed: number };
	recentJobs: AdminDashboardJob[];
}

const number = new Intl.NumberFormat("en-US");
const n = (value: number) => number.format(value);

function sum(counts: Record<string, number>) {
	return Object.values(counts).reduce((a, b) => a + b, 0);
}

/** One colour per state, used for the bars, their keys and the job list. */
const STATE_COLOUR = {
	archived: "bg-foreground/25",
	draft: "bg-amber-400",
	failed: "bg-rose-500",
	published: "bg-emerald-500",
	running: "bg-sky-500",
	waiting: "bg-foreground/25",
} as const;

type StateColour = keyof typeof STATE_COLOUR;

const JOB_STATE: Record<string, { colour: StateColour; label: string }> = {
	completed: { colour: "published", label: "Done" },
	done: { colour: "published", label: "Done" },
	failed: { colour: "failed", label: "Failed" },
	pending: { colour: "waiting", label: "Queued" },
	queued: { colour: "waiting", label: "Queued" },
	running: { colour: "running", label: "Running" },
};

const SOURCE_LABEL: Record<string, string> = {
	bulk: "Bulk run",
	discord: "Discord",
	github: "GitHub",
	telegram: "Telegram",
	url: "Single link",
};

const when = new Intl.DateTimeFormat("en-GB", {
	day: "numeric",
	hour: "2-digit",
	minute: "2-digit",
	month: "short",
});

/** One number in the catalog panel: label, a muted line, then the figure. */
function Stat({
	detail,
	href,
	label,
	value,
}: {
	detail: string;
	href: string;
	label: string;
	value: number;
}) {
	const { Link } = useAdminKit();
	return (
		<Link
			className="group flex flex-col rounded-xl outline-none focus-visible:ring-2 focus-visible:ring-ring"
			href={href}
		>
			<span className="font-medium text-[15px] text-foreground underline-offset-4 group-hover:underline">
				{label}
			</span>
			<span className="mt-1 text-[15px] text-foreground/55">{detail}</span>
			<span className="mt-4 text-[40px] text-foreground tabular-nums leading-none tracking-[-0.03em]">
				{n(value)}
			</span>
		</Link>
	);
}

interface Part {
	colour: StateColour;
	label: string;
	value: number;
}

/** A labelled bar split by state, with its key under it. */
function StateBar({
	href,
	label,
	parts,
}: {
	href: string;
	label: string;
	parts: Part[];
}) {
	const { Link } = useAdminKit();
	const total = parts.reduce((a, p) => a + p.value, 0);
	return (
		<div className="flex flex-col gap-3">
			<div className="flex items-baseline justify-between gap-4">
				<Link
					className="font-medium text-[15px] text-foreground underline-offset-4 outline-none hover:underline focus-visible:underline"
					href={href}
				>
					{label}
				</Link>
				<span className="text-foreground/45 text-sm tabular-nums">
					{n(total)} total
				</span>
			</div>
			<div className="flex h-2 gap-0.5 overflow-hidden rounded-full bg-foreground/[0.06]">
				{parts
					.filter((p) => p.value > 0)
					.map((p) => (
						<span
							className={cn("h-full rounded-full", STATE_COLOUR[p.colour])}
							key={p.label}
							style={{ flexBasis: 0, flexGrow: p.value }}
						/>
					))}
			</div>
			<div className="flex flex-wrap gap-x-5 gap-y-1 text-sm">
				{parts.map((p) => (
					<span
						className="flex items-center gap-2 text-foreground/55"
						key={p.label}
					>
						<span
							className={cn("size-2 rounded-full", STATE_COLOUR[p.colour])}
						/>
						{p.label}
						<span className="text-foreground tabular-nums">{n(p.value)}</span>
					</span>
				))}
			</div>
		</div>
	);
}

function statusParts(counts: Record<string, number>): Part[] {
	return [
		{ colour: "published", label: "Published", value: counts.published ?? 0 },
		{ colour: "draft", label: "Draft", value: counts.draft ?? 0 },
		{ colour: "archived", label: "Archived", value: counts.archived ?? 0 },
	];
}

function PipelineRow({ label, value }: { label: string; value: string }) {
	return (
		<div className="flex items-baseline justify-between gap-4 py-2.5 text-[15px]">
			<span className="text-foreground/60">{label}</span>
			<span className="text-foreground tabular-nums">{value}</span>
		</div>
	);
}

function RecentJobs({ jobs }: { jobs: AdminDashboardJob[] }) {
	return (
		<div className={cn("flex flex-col rounded-2xl p-3", ADMIN_PANEL_FILL)}>
			{jobs.map((job) => {
				const state = JOB_STATE[job.status] ?? {
					colour: "waiting",
					label: job.status,
				};
				return (
					<div
						className="grid grid-cols-[1fr_auto] items-center gap-x-4 gap-y-0.5 rounded-xl px-4 py-3 text-[15px] sm:grid-cols-[8rem_1fr_auto]"
						key={job.id}
					>
						<span className="flex items-center gap-2 font-medium text-foreground">
							<span
								className={cn(
									"size-2 shrink-0 rounded-full",
									STATE_COLOUR[state.colour]
								)}
							/>
							{SOURCE_LABEL[job.sourceKind] ?? job.sourceKind}
						</span>
						<span className="order-3 col-span-2 text-foreground/55 sm:order-none sm:col-span-1">
							{state.label}, {n(job.extractedCount)} extracted
							{job.errors > 0 && (
								<span className="text-rose-600 dark:text-rose-400">
									, {n(job.errors)} {job.errors === 1 ? "error" : "errors"}
								</span>
							)}
						</span>
						<time
							className="text-foreground/45 tabular-nums"
							dateTime={job.createdAt}
							suppressHydrationWarning
						>
							{when.format(new Date(job.createdAt))}
						</time>
					</div>
				);
			})}
		</div>
	);
}

export function AdminDashboardView({ data }: { data: AdminDashboardData }) {
	const {
		brandCount,
		candidates,
		entries,
		news,
		pipeline,
		rawSources,
		recentJobs,
	} = data;
	const pending = candidates.pending ?? 0;
	const rawTotal = rawSources.processed + rawSources.unprocessed;

	const { Link } = useAdminKit();
	const failed = pipeline?.failed ?? 0;
	const textAction =
		"rounded-md text-foreground underline-offset-4 outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring";

	return (
		<AdminPage width="narrow">
			<div className="flex flex-col gap-10">
				<AdminPageHeader
					subtitle="Here is what is happening with Update Night."
					title="Overview"
				/>
				<AdminNotice
					action={<Link href="/admin/scrape">Open scrape</Link>}
					tone="info"
				>
					{failed > 0
						? `${n(failed)} scraped links failed to import.`
						: "The catalog and the scraper all look good."}
				</AdminNotice>
			</div>

			<AdminSection title="Your catalog">
				<div
					className={cn(
						"grid grid-cols-2 gap-x-6 gap-y-10 rounded-2xl p-7 sm:p-9 lg:grid-cols-4",
						ADMIN_PANEL_FILL
					)}
				>
					<Stat
						detail={`${n(entries.published ?? 0)} published`}
						href="/admin/entries"
						label="Entries"
						value={sum(entries)}
					/>
					<Stat
						detail={`${n(news.published ?? 0)} published`}
						href="/admin/news"
						label="News"
						value={sum(news)}
					/>
					<Stat
						detail="Brands and makers"
						href="/admin/brands"
						label="Publishers"
						value={brandCount}
					/>
					<Stat
						detail={pending > 0 ? "Waiting for review" : "Nothing to review"}
						href="/admin/scrape"
						label="Candidates"
						value={pending}
					/>
				</div>
			</AdminSection>

			<AdminSection title="Catalog status">
				<div
					className={cn(
						"flex flex-col gap-8 rounded-2xl p-7 sm:p-9",
						ADMIN_PANEL_FILL
					)}
				>
					<StateBar
						href="/admin/entries"
						label="Entries"
						parts={statusParts(entries)}
					/>
					<StateBar href="/admin/news" label="News" parts={statusParts(news)} />
				</div>
			</AdminSection>

			<AdminSection
				action={
					<Link className={textAction} href="/admin/scrape">
						Open scrape
					</Link>
				}
				title="Scrape pipeline"
			>
				<div
					className={cn(
						"flex flex-col rounded-2xl px-7 py-5 sm:px-9",
						ADMIN_PANEL_FILL
					)}
				>
					<PipelineRow
						label="Raw sources"
						value={`${n(rawSources.processed)} of ${n(rawTotal)} read`}
					/>
					{pipeline && (
						<>
							<PipelineRow label="Ingested" value={n(pipeline.ingested)} />
							<PipelineRow
								label="Into the catalog"
								value={n(pipeline.catalog)}
							/>
							<PipelineRow label="Into news" value={n(pipeline.news)} />
							<PipelineRow label="Skipped" value={n(pipeline.skipped)} />
							<PipelineRow label="Failed" value={n(pipeline.failed)} />
						</>
					)}
					<PipelineRow
						label="Candidates"
						value={`${n(candidates.approved ?? 0)} approved, ${n(candidates.rejected ?? 0)} rejected`}
					/>
				</div>
			</AdminSection>

			{recentJobs.length > 0 && (
				<AdminSection
					action={
						<Link className={textAction} href="/admin/scrape">
							View all
						</Link>
					}
					title="Recent scrape jobs"
				>
					<RecentJobs jobs={recentJobs} />
				</AdminSection>
			)}
		</AdminPage>
	);
}
