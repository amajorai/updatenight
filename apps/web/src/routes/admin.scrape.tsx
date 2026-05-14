import { useQuery, useQueryClient } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import { createServerFn } from "@tanstack/react-start";
import type { ColumnDef } from "@tanstack/react-table";
import { RefreshCwIcon, TrashIcon } from "lucide-react";
import * as React from "react";
import { DataGrid } from "@/components/data-grid/data-grid";
import { getDataGridSelectColumn } from "@/components/data-grid/data-grid-select-column";
import { DataGridFilterMenu } from "@/components/data-grid/data-grid-filter-menu";
import { DataGridSortMenu } from "@/components/data-grid/data-grid-sort-menu";
import { DataGridViewMenu } from "@/components/data-grid/data-grid-view-menu";
import { useDataGrid } from "@/hooks/use-data-grid";
import { Badge } from "@updatenight/ui/components/badge";
import { Button } from "@updatenight/ui/components/button";
import {
	Card,
	CardDescription,
	CardFooter,
	CardHeader,
	CardTitle,
} from "@updatenight/ui/components/card";
import {
	DropdownMenuItem,
	DropdownMenuSeparator,
} from "@updatenight/ui/components/dropdown-menu";
import { toast } from "sonner";

// ─── Types ───────────────────────────────────────────────────────────────────

interface RawSourceRow {
	_id: string;
	kind: string;
	url: string;
	processed: boolean;
	createdAt: string;
}

type ScrapeStatus = Awaited<ReturnType<typeof fetchScrapeStatus>>;
type TriggerResult = { jobId: string; total?: number; newUrls?: number };
type ImportResult = {
	jobId: string;
	status: string;
	errors: string[];
	url: string;
	entry?: { name: string; homepageUrl: string } | null;
};

// ─── Server functions ────────────────────────────────────────────────────────

const fetchScrapeStatus = createServerFn({ method: "GET" }).handler(async () => {
	const { connectMongo, Entry, News, RawSource, ScrapeJob } =
		await import("@updatenight/db");
	await connectMongo();

	const [rawSourceStats, entryStats, newsStats, recentJobs] =
		await Promise.all([
			RawSource.aggregate([
				{
					$group: {
						_id: { kind: "$kind", processed: "$processed" },
						count: { $sum: 1 },
					},
				},
			]),
			Entry.aggregate([{ $group: { _id: "$status", count: { $sum: 1 } } }]),
			News.aggregate([{ $group: { _id: "$status", count: { $sum: 1 } } }]),
			// biome-ignore lint/suspicious/noExplicitAny: mongoose lean type
			(ScrapeJob.find({}).sort({ createdAt: -1 }).limit(8).lean() as Promise<any[]>),
		]);

	const byKind: Record<string, { processed: number; unprocessed: number }> = {};
	for (const row of rawSourceStats) {
		const kind = row._id.kind as string;
		if (!byKind[kind]) byKind[kind] = { processed: 0, unprocessed: 0 };
		if (row._id.processed) byKind[kind].processed += row.count;
		else byKind[kind].unprocessed += row.count;
	}

	return {
		rawSources: byKind,
		entries: Object.fromEntries(
			entryStats.map((r: { _id: string; count: number }) => [r._id, r.count])
		) as Record<string, number>,
		news: Object.fromEntries(
			newsStats.map((r: { _id: string; count: number }) => [r._id, r.count])
		) as Record<string, number>,
		// biome-ignore lint/suspicious/noExplicitAny: mongoose lean type
		recentJobs: recentJobs.map((j: any) => ({
			id: j._id.toString(),
			sourceKind: j.sourceKind,
			status: j.status,
			inputSize: j.inputSize,
			extractedCount: j.extractedCount,
			errors: j.errors ?? [],
			createdAt: j.createdAt?.toISOString(),
		})),
	};
});

const importOneGithubStar = createServerFn({ method: "POST" }).handler(async () => {
	const { connectMongo, RawSource, ScrapeJob, Entry } = await import("@updatenight/db");
	const { discoverGitHubStars, runJob } = await import("@updatenight/scraper");
	await connectMongo();

	const stars = await discoverGitHubStars(100);
	let pick: (typeof stars)[0] | null = null;
	for (const star of stars) {
		const alreadyProcessed = await RawSource.findOne({ kind: "github", url: star.url, processed: true }).lean();
		if (alreadyProcessed) continue;
		const alreadyEntry = await Entry.findOne({ $or: [{ repoUrl: star.url }, { homepageUrl: star.url }] }).lean();
		if (alreadyEntry) continue;
		pick = star;
		break;
	}
	if (!pick) throw new Error("All recent 100 stars already imported");

	const job = await ScrapeJob.create({ status: "queued", sourceKind: "github", inputSize: 1, extractedCount: 0, errors: [] });
	const jobId = job._id.toString();

	await RawSource.findOneAndUpdate(
		{ kind: "github", url: pick.url },
		{ $set: { ref: jobId, processed: false }, $setOnInsert: { kind: "github", url: pick.url, rawText: pick.rawText } },
		{ upsert: true }
	);

	await runJob(jobId);

	const updatedJob = await ScrapeJob.findById(jobId).lean();
	// biome-ignore lint/suspicious/noExplicitAny: mongoose lean
	const entry = await Entry.findOne({ $or: [{ repoUrl: pick.url }, { homepageUrl: pick.url }] }).lean() as any;

	return {
		jobId,
		status: (updatedJob as { status?: string })?.status ?? "unknown",
		errors: (updatedJob as { errors?: string[] })?.errors ?? [],
		url: pick.url,
		entry: entry ? { name: entry.name, homepageUrl: entry.homepageUrl } : null,
	};
});

const triggerGithubScrape = createServerFn({ method: "POST" }).handler(async () => {
	const { connectMongo, RawSource, ScrapeJob } = await import("@updatenight/db");
	const { discoverGitHubStars, runJob } = await import("@updatenight/scraper");
	await connectMongo();

	const candidates = await discoverGitHubStars();
	const job = await ScrapeJob.create({ status: "queued", sourceKind: "github", inputSize: candidates.length, extractedCount: 0, errors: [] });
	const jobId = job._id.toString();

	let created = 0;
	for (const c of candidates) {
		const r = await RawSource.findOneAndUpdate(
			{ kind: "github", url: c.url },
			{ $setOnInsert: { kind: "github", ref: jobId, url: c.url, rawText: c.rawText, processed: false } },
			{ upsert: true, includeResultMetadata: true }
		);
		if (r?.lastErrorObject?.updatedExisting === false) {
			created++;
		} else {
			await RawSource.updateOne({ kind: "github", url: c.url, processed: false }, { $set: { ref: jobId } });
		}
	}

	job.inputSize = candidates.length;
	await job.save();

	// biome-ignore lint/suspicious/noEmptyBlockStatements: fire-and-forget
	runJob(jobId).catch((_e) => {});

	return { jobId, total: candidates.length, newUrls: created };
});

async function importOneSource(
	kind: "discord" | "telegram",
	// biome-ignore lint/suspicious/noExplicitAny: mongoose models
	models: { RawSource: any; ScrapeJob: any; Entry: any },
	// biome-ignore lint/suspicious/noExplicitAny: mongoose models
	runJob: any
) {
	const { RawSource, ScrapeJob, Entry } = models;
	const skipped: string[] = [];
	const MAX_TRIES = 10;

	for (let i = 0; i < MAX_TRIES; i++) {
		const source = await RawSource.findOne({
			kind,
			processed: false,
			...(skipped.length > 0 ? { _id: { $nin: skipped } } : {}),
		}).lean();
		if (!source) throw new Error(`No more unprocessed ${kind} URLs (tried ${i})`);

		const job = await ScrapeJob.create({ status: "queued", sourceKind: kind, inputSize: 1, extractedCount: 0, errors: [] });
		const jobId = job._id.toString();

		await RawSource.updateOne({ _id: source._id }, { $set: { ref: jobId } });
		await runJob(jobId);

		const updatedJob = await ScrapeJob.findById(jobId).lean();
		// biome-ignore lint/suspicious/noExplicitAny: lean type
		const entry = await Entry.findOne({ homepageUrl: (source as any).url }).lean() as any;
		const hasErrors = (updatedJob as { errors?: string[] })?.errors?.length;

		if (entry || hasErrors) {
			return {
				jobId,
				status: (updatedJob as { status?: string })?.status ?? "unknown",
				errors: (updatedJob as { errors?: string[] })?.errors ?? [],
				url: (source as { url?: string }).url ?? "",
				entry: entry ? { name: entry.name, homepageUrl: entry.homepageUrl } : null,
			};
		}

		skipped.push(source._id.toString());
	}

	throw new Error(`Could not import from first ${MAX_TRIES} ${kind} URLs`);
}

const importOneDiscord = createServerFn({ method: "POST" }).handler(async () => {
	const { connectMongo, RawSource, ScrapeJob, Entry } = await import("@updatenight/db");
	const { ingestAllDiscordChannels, runJob } = await import("@updatenight/scraper");
	await connectMongo();
	await ingestAllDiscordChannels();
	return importOneSource("discord", { RawSource, ScrapeJob, Entry }, runJob);
});

const importOneTelegram = createServerFn({ method: "POST" }).handler(async () => {
	const { connectMongo, RawSource, ScrapeJob, Entry } = await import("@updatenight/db");
	const { ingestTelegramPosts, runJob } = await import("@updatenight/scraper");
	await connectMongo();
	await ingestTelegramPosts(7);
	return importOneSource("telegram", { RawSource, ScrapeJob, Entry }, runJob);
});

const triggerDiscordScrape = createServerFn({ method: "POST" }).handler(async () => {
	const { connectMongo } = await import("@updatenight/db");
	const { ingestAllDiscordChannels, claimAndRun } = await import("@updatenight/scraper");
	await connectMongo();
	await ingestAllDiscordChannels();
	const jobId = await claimAndRun("discord");
	return { jobId };
});

const triggerTelegramScrape = createServerFn({ method: "POST" }).handler(async () => {
	const { connectMongo } = await import("@updatenight/db");
	const { ingestTelegramPosts, claimAndRun } = await import("@updatenight/scraper");
	await connectMongo();
	await ingestTelegramPosts(7);
	const jobId = await claimAndRun("telegram");
	return { jobId };
});

const fetchRawSources = createServerFn({ method: "GET" })
	.inputValidator((data: { kind?: string; processed?: string }) => data)
	.handler(async ({ data }) => {
		const { connectMongo, RawSource } = await import("@updatenight/db");
		await connectMongo();
		const filter: Record<string, unknown> = {};
		if (data.kind && data.kind !== "all") filter.kind = data.kind;
		if (data.processed && data.processed !== "all") filter.processed = data.processed === "true";
		// biome-ignore lint/suspicious/noExplicitAny: mongoose lean type
		const rawSources = await (RawSource.find(filter).sort({ createdAt: -1 }).limit(500).lean() as Promise<any[]>);
		// biome-ignore lint/suspicious/noExplicitAny: mongoose lean type
		return rawSources.map((s: any): RawSourceRow => ({
			_id: s._id.toString(),
			kind: s.kind as string,
			url: s.url as string,
			processed: s.processed as boolean,
			createdAt: s.createdAt?.toISOString() ?? "",
		}));
	});

const deleteRawSource = createServerFn({ method: "POST" })
	.inputValidator((data: { id: string }) => data)
	.handler(async ({ data }) => {
		const { connectMongo, RawSource } = await import("@updatenight/db");
		await connectMongo();
		await RawSource.findByIdAndDelete(data.id);
		return { ok: true };
	});

const resetRawSource = createServerFn({ method: "POST" })
	.inputValidator((data: { id: string }) => data)
	.handler(async ({ data }) => {
		const { connectMongo, RawSource } = await import("@updatenight/db");
		await connectMongo();
		await RawSource.findByIdAndUpdate(data.id, { $set: { processed: false } });
		return { ok: true };
	});

const purgeRawSources = createServerFn({ method: "POST" })
	.inputValidator((data: { kind: string; processed: string }) => data)
	.handler(async ({ data }) => {
		const { connectMongo, RawSource } = await import("@updatenight/db");
		await connectMongo();
		const filter: Record<string, unknown> = {};
		if (data.kind !== "all") filter.kind = data.kind;
		if (data.processed !== "all") filter.processed = data.processed === "true";
		const result = await RawSource.deleteMany(filter);
		return { ok: true, deleted: result.deletedCount };
	});

const bulkDeleteRawSources = createServerFn({ method: "POST" })
	.inputValidator((data: { ids: string[] }) => data)
	.handler(async ({ data }) => {
		const { connectMongo, RawSource } = await import("@updatenight/db");
		await connectMongo();
		await RawSource.deleteMany({ _id: { $in: data.ids } });
		return { ok: true };
	});

// ─── Route ───────────────────────────────────────────────────────────────────

export const Route = createFileRoute("/admin/scrape")({
	loader: () => fetchScrapeStatus(),
	component: ScrapeAdmin,
});

// ─── Helpers ─────────────────────────────────────────────────────────────────

function jobStatusVariant(status: string) {
	if (status === "done") return "secondary" as const;
	if (status === "running") return "default" as const;
	if (status === "failed") return "destructive" as const;
	return "outline" as const;
}

function ImportOneResult({ result, error }: { result: ImportResult | null; error: string | null }) {
	if (!result && !error) return null;
	const failed = !!error || result?.status === "failed";
	return (
		<div className={`mt-3 rounded-md border p-3 text-xs ${failed ? "border-destructive/30 bg-destructive/10 text-destructive" : "border-border bg-muted"}`}>
			{error && <p>{error}</p>}
			{result && (
				<div className="space-y-1">
					<p className="truncate font-mono text-muted-foreground">{result.url}</p>
					{result.entry && (
						<p className="font-medium text-foreground">{result.entry.name} &mdash; {result.entry.homepageUrl}</p>
					)}
					{!result.entry && result.errors.length === 0 && (
						<p className="text-muted-foreground">Skipped (already exists or no output)</p>
					)}
					{result.errors.map((e, i) => <p className="text-destructive" key={i}>{e}</p>)}
				</div>
			)}
		</div>
	);
}

// ─── RawSources columns ───────────────────────────────────────────────────────

const RAW_SOURCE_COLUMNS: ColumnDef<RawSourceRow>[] = [
	getDataGridSelectColumn<RawSourceRow>(),
	{
		accessorKey: "kind",
		header: "Kind",
		size: 100,
		meta: {
			cell: {
				variant: "select",
				options: [
					{ value: "github", label: "GitHub" },
					{ value: "discord", label: "Discord" },
					{ value: "telegram", label: "Telegram" },
					{ value: "text-paste", label: "Text paste" },
				],
			},
		},
	},
	{
		accessorKey: "processed",
		header: "Processed",
		size: 100,
		cell: ({ getValue }) => {
			const v = getValue() as boolean;
			return (
				<span className={`px-2 text-xs font-medium ${v ? "text-emerald-500" : "text-amber-500"}`}>
					{v ? "done" : "pending"}
				</span>
			);
		},
	},
	{
		accessorKey: "url",
		header: "URL",
		size: 480,
		cell: ({ getValue }) => (
			<span className="px-2 font-mono text-xs text-muted-foreground truncate block">
				{getValue() as string}
			</span>
		),
	},
	{
		accessorKey: "createdAt",
		header: "Created",
		size: 110,
		cell: ({ getValue }) => (
			<span className="px-2 text-xs text-muted-foreground">
				{new Date(getValue() as string).toLocaleDateString()}
			</span>
		),
	},
];

// ─── RawSourcesGrid ───────────────────────────────────────────────────────────

const RAW_SOURCES_KEY = ["admin", "raw-sources"] as const;

function RawSourcesGrid() {
	const queryClient = useQueryClient();
	const [enabled, setEnabled] = React.useState(false);

	const { data = [], isFetching } = useQuery({
		queryKey: RAW_SOURCES_KEY,
		queryFn: () => fetchRawSources({ data: {} }),
		enabled,
	});

	const loaded = enabled;
	const loading = isFetching;

	function load() {
		if (enabled) {
			queryClient.invalidateQueries({ queryKey: RAW_SOURCES_KEY });
		} else {
			setEnabled(true);
		}
	}

	function invalidate() {
		queryClient.invalidateQueries({ queryKey: RAW_SOURCES_KEY });
	}

	function patchCache(updater: (prev: RawSourceRow[]) => RawSourceRow[]) {
		queryClient.setQueryData<RawSourceRow[]>(RAW_SOURCES_KEY, (prev) => updater(prev ?? []));
	}

	const grid = useDataGrid<RawSourceRow>({
		data,
		columns: RAW_SOURCE_COLUMNS,
		rowHeight: "short",
		enableSearch: true,
		getRowId: (row) => row._id,
		onRowsDelete: async (rows) => {
			const ids = rows.map((r) => r._id);
			patchCache((prev) => prev.filter((r) => !ids.includes(r._id)));
			await bulkDeleteRawSources({ data: { ids } });
			invalidate();
			toast.success(`Deleted ${ids.length}`);
		},
	});

	const selectedRows = grid.table.getSelectedRowModel().rows;
	const selectedIds = selectedRows.map((r) => r.original._id);

	const contextMenuExtraItems = React.useCallback(
		(rowIndex: number | null) => {
			if (rowIndex === null) return null;
			const row = data[rowIndex];
			if (!row) return null;
			return (
				<>
					{row.processed && (
						<DropdownMenuItem
							onSelect={async () => {
								patchCache((prev) => prev.map((r) => r._id === row._id ? { ...r, processed: false } : r));
								await resetRawSource({ data: { id: row._id } });
								invalidate();
								toast.success("Reset to unprocessed");
							}}
						>
							<RefreshCwIcon className="mr-2 size-3.5" />
							Reset
						</DropdownMenuItem>
					)}
					<DropdownMenuSeparator />
					<DropdownMenuItem
						variant="destructive"
						onSelect={async () => {
							patchCache((prev) => prev.filter((r) => r._id !== row._id));
							await deleteRawSource({ data: { id: row._id } });
							invalidate();
							toast.success("Deleted");
						}}
					>
						<TrashIcon className="mr-2 size-3.5" />
						Delete
					</DropdownMenuItem>
					<DropdownMenuSeparator />
				</>
			);
		},
		[data],
	);

	return (
		<section>
			<div className="mb-4 flex items-center gap-3">
				<h2 className="font-medium text-foreground text-sm">Raw sources</h2>
				<span className="text-muted-foreground text-xs">Dedup table — processed URLs won&apos;t be re-scraped</span>
				<Button disabled={loading} onClick={load} size="sm" variant="outline">
					{loading ? "Loading…" : loaded ? "Refresh" : "Load"}
				</Button>
				{loaded && data.length > 0 && (
					<Button
						className="ml-auto border-destructive/40 text-destructive hover:bg-destructive/10"
						size="sm"
						variant="outline"
						onClick={async () => {
							if (!window.confirm(`Purge all ${data.length} raw sources?`)) return;
							await purgeRawSources({ data: { kind: "all", processed: "all" } });
							queryClient.setQueryData(RAW_SOURCES_KEY, []);
							invalidate();
							toast.success("Purged");
						}}
					>
						Purge all
					</Button>
				)}
			</div>

			{loaded && (
				<>
					<div className="mb-3 flex items-center gap-2">
						<DataGridFilterMenu table={grid.table} />
						<DataGridSortMenu table={grid.table} />
						<DataGridViewMenu table={grid.table} />
						<span className="ml-auto text-xs text-muted-foreground">{data.length} sources</span>
						{selectedIds.length > 0 && (
							<Button
								size="sm"
								variant="destructive"
								onClick={async () => {
									if (!window.confirm(`Delete ${selectedIds.length} sources?`)) return;
									patchCache((prev) => prev.filter((r) => !selectedIds.includes(r._id)));
									await bulkDeleteRawSources({ data: { ids: selectedIds } });
									grid.table.resetRowSelection();
									invalidate();
									toast.success(`Deleted ${selectedIds.length}`);
								}}
							>
								Delete selected ({selectedIds.length})
							</Button>
						)}
					</div>
					<DataGrid
						{...grid}
						height={500}
						contextMenuExtraItems={contextMenuExtraItems}
					/>
				</>
			)}
		</section>
	);
}

// ─── ScrapeAdmin ─────────────────────────────────────────────────────────────

function ScrapeAdmin() {
	const initialStatus = Route.useLoaderData();

	const [scrapeStatus, setScrapeStatus] = React.useState<ScrapeStatus>(initialStatus);
	const [loadingStatus, setLoadingStatus] = React.useState(false);

	const [importResult, setImportResult] = React.useState<ImportResult | null>(null);
	const [importError, setImportError] = React.useState<string | null>(null);
	const [importing, setImporting] = React.useState(false);

	const [discordImportResult, setDiscordImportResult] = React.useState<ImportResult | null>(null);
	const [discordImportError, setDiscordImportError] = React.useState<string | null>(null);
	const [importingDiscord, setImportingDiscord] = React.useState(false);

	const [telegramImportResult, setTelegramImportResult] = React.useState<ImportResult | null>(null);
	const [telegramImportError, setTelegramImportError] = React.useState<string | null>(null);
	const [importingTelegram, setImportingTelegram] = React.useState(false);

	const [triggering, setTriggering] = React.useState<string | null>(null);
	const [triggerResult, setTriggerResult] = React.useState<(TriggerResult & { kind: string }) | null>(null);

	async function loadStatus() {
		setLoadingStatus(true);
		try {
			setScrapeStatus(await fetchScrapeStatus());
		} finally {
			setLoadingStatus(false);
		}
	}

	async function runTrigger(kind: string, fn: () => Promise<TriggerResult>) {
		setTriggering(kind);
		setTriggerResult(null);
		try {
			const r = await fn();
			setTriggerResult({ ...r, kind });
			await loadStatus();
		} catch {
			setTriggerResult({ jobId: "", kind });
		} finally {
			setTriggering(null);
		}
	}

	return (
		<div className="max-w-4xl space-y-8 p-4">
			{/* Scrape triggers */}
			<section>
				<h2 className="mb-4 font-medium text-foreground text-sm">Scrape sources</h2>
				<div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
					<Card size="sm" className="bg-foreground/[0.03] shadow-none ring-0">
						<CardHeader>
							<CardTitle className="text-sm">GitHub stars</CardTitle>
							<CardDescription className="text-xs">
								Imports starred repos directly as entries. Process AI separately.
							</CardDescription>
						</CardHeader>
						<CardFooter className="flex-col items-start gap-0">
							<div className="flex gap-2">
								<Button
									disabled={importing || triggering !== null}
									onClick={async () => {
										setImporting(true);
										setImportResult(null);
										setImportError(null);
										try {
											const r = await importOneGithubStar();
											setImportResult(r);
										} catch (err) {
											setImportError(String(err));
										} finally {
											setImporting(false);
										}
									}}
									size="sm"
									variant="outline"
								>
									{importing ? "Importing…" : "Import 1"}
								</Button>
								<Button
									disabled={triggering !== null}
									onClick={() => runTrigger("github", triggerGithubScrape)}
									size="sm"
								>
									{triggering === "github" ? "Running…" : "Scrape all"}
								</Button>
							</div>
							<ImportOneResult error={importError} result={importResult} />
						</CardFooter>
					</Card>

					<Card size="sm" className="bg-foreground/[0.03] shadow-none ring-0">
						<CardHeader>
							<CardTitle className="text-sm">Discord</CardTitle>
							<CardDescription className="text-xs">
								Pulls URLs from configured channels. Imports as entries for later processing.
							</CardDescription>
						</CardHeader>
						<CardFooter className="flex-col items-start gap-0">
							<div className="flex gap-2">
								<Button
									disabled={importingDiscord || triggering !== null}
									onClick={async () => {
										setImportingDiscord(true);
										setDiscordImportResult(null);
										setDiscordImportError(null);
										try {
											const r = await importOneDiscord();
											setDiscordImportResult(r);
										} catch (err) {
											setDiscordImportError(String(err));
										} finally {
											setImportingDiscord(false);
										}
									}}
									size="sm"
									variant="outline"
								>
									{importingDiscord ? "Importing…" : "Import 1"}
								</Button>
								<Button
									disabled={triggering !== null}
									onClick={() => runTrigger("discord", triggerDiscordScrape)}
									size="sm"
								>
									{triggering === "discord" ? "Running…" : "Scrape all"}
								</Button>
							</div>
							<ImportOneResult error={discordImportError} result={discordImportResult} />
						</CardFooter>
					</Card>

					<Card size="sm" className="bg-foreground/[0.03] shadow-none ring-0">
						<CardHeader>
							<CardTitle className="text-sm">Telegram</CardTitle>
							<CardDescription className="text-xs">
								Fetches last 7 days from the relay. Imports as entries for later processing.
							</CardDescription>
						</CardHeader>
						<CardFooter className="flex-col items-start gap-0">
							<div className="flex gap-2">
								<Button
									disabled={importingTelegram || triggering !== null}
									onClick={async () => {
										setImportingTelegram(true);
										setTelegramImportResult(null);
										setTelegramImportError(null);
										try {
											const r = await importOneTelegram();
											setTelegramImportResult(r);
										} catch (err) {
											setTelegramImportError(String(err));
										} finally {
											setImportingTelegram(false);
										}
									}}
									size="sm"
									variant="outline"
								>
									{importingTelegram ? "Importing…" : "Import 1"}
								</Button>
								<Button
									disabled={triggering !== null}
									onClick={() => runTrigger("telegram", triggerTelegramScrape)}
									size="sm"
								>
									{triggering === "telegram" ? "Running…" : "Scrape all"}
								</Button>
							</div>
							<ImportOneResult error={telegramImportError} result={telegramImportResult} />
						</CardFooter>
					</Card>
				</div>

				{triggerResult && (
					<div className="mt-3 rounded-md border border-border bg-muted p-3 text-muted-foreground text-xs">
						<span className="font-medium text-foreground">{triggerResult.kind}</span> job started
						{triggerResult.total !== undefined && ` · ${triggerResult.total} URLs`}
						{triggerResult.newUrls !== undefined && ` · ${triggerResult.newUrls} new`}
						{" — processing in background. Hit Refresh to check."}
					</div>
				)}
			</section>

			{/* Status */}
			<section>
				<div className="mb-4 flex items-center gap-3">
					<h2 className="font-medium text-foreground text-sm">Import status</h2>
					<Button disabled={loadingStatus} onClick={loadStatus} size="sm" variant="outline">
						{loadingStatus ? "Loading…" : "Refresh"}
					</Button>
				</div>
				<Card size="sm" className="bg-foreground/[0.03] shadow-none ring-0">
					<CardHeader>
						<div className="grid grid-cols-2 gap-6 text-xs sm:grid-cols-3">
							<div>
								<p className="mb-2 font-medium text-muted-foreground text-xs uppercase tracking-wide">Raw sources</p>
								{Object.keys(scrapeStatus.rawSources).length === 0 && <p className="text-muted-foreground">none</p>}
								{Object.entries(scrapeStatus.rawSources).map(([kind, counts]) => (
									<div className="mb-1" key={kind}>
										<span className="text-foreground">{kind}</span>
										<div className="ml-2 text-muted-foreground">
											<span className="text-emerald-500">{counts.processed} done</span>
											{" / "}
											<span className="text-yellow-500">{counts.unprocessed} pending</span>
										</div>
									</div>
								))}
							</div>
							<div>
								<p className="mb-2 font-medium text-muted-foreground text-xs uppercase tracking-wide">Entries</p>
								{Object.keys(scrapeStatus.entries).length === 0 && <p className="text-muted-foreground">none</p>}
								{Object.entries(scrapeStatus.entries).map(([s, n]) => (
									<p key={s}><span className="text-muted-foreground">{s}:</span> {n}</p>
								))}
							</div>
							<div>
								<p className="mb-2 font-medium text-muted-foreground text-xs uppercase tracking-wide">News</p>
								{Object.keys(scrapeStatus.news).length === 0 && <p className="text-muted-foreground">none</p>}
								{Object.entries(scrapeStatus.news).map(([s, n]) => (
									<p key={s}><span className="text-muted-foreground">{s}:</span> {n}</p>
								))}
							</div>
						</div>
					</CardHeader>
					{scrapeStatus.recentJobs.length > 0 && (
						<CardFooter className="flex-col items-start gap-2">
							<p className="font-medium text-muted-foreground text-xs uppercase tracking-wide">Recent jobs</p>
							<div className="w-full space-y-1.5">
								{scrapeStatus.recentJobs.map((j) => (
									<div className="flex items-center gap-2 text-xs" key={j.id}>
										<Badge variant={jobStatusVariant(j.status)}>{j.status}</Badge>
										<span className="text-muted-foreground">{j.sourceKind}</span>
										<span>{j.extractedCount}/{j.inputSize} extracted</span>
										{j.errors.length > 0 && (
											<span className="text-destructive" title={j.errors[0]}>
												{j.errors.length} error{j.errors.length > 1 ? "s" : ""}
											</span>
										)}
									</div>
								))}
							</div>
						</CardFooter>
					)}
				</Card>
			</section>

			{/* Raw sources grid */}
			<RawSourcesGrid />
		</div>
	);
}
