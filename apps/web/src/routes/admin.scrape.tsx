import { createFileRoute } from "@tanstack/react-router";
import { createServerFn } from "@tanstack/react-start";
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
	Dialog,
	DialogContent,
	DialogHeader,
	DialogTitle,
} from "@updatenight/ui/components/dialog";
import { Input } from "@updatenight/ui/components/input";
import { NativeSelect, NativeSelectOption } from "@updatenight/ui/components/native-select";
import { Textarea } from "@updatenight/ui/components/textarea";
import { ToggleGroup, ToggleGroupItem } from "@updatenight/ui/components/toggle-group";
import { useState } from "react";

const PAGE_SIZE = 20;

// ─── Server functions ────────────────────────────────────────────────────────

const fetchScrapeStatus = createServerFn({ method: "GET" }).handler(async () => {
	const { connectMongo, Entry, News, Candidate, RawSource, ScrapeJob } =
		await import("@updatenight/db");
	await connectMongo();

	const [rawSourceStats, candidateStats, entryStats, newsStats, recentJobs] =
		await Promise.all([
			RawSource.aggregate([
				{
					$group: {
						_id: { kind: "$kind", processed: "$processed" },
						count: { $sum: 1 },
					},
				},
			]),
			Candidate.aggregate([{ $group: { _id: "$status", count: { $sum: 1 } } }]),
			Entry.aggregate([{ $group: { _id: "$status", count: { $sum: 1 } } }]),
			News.aggregate([{ $group: { _id: "$status", count: { $sum: 1 } } }]),
			// biome-ignore lint/suspicious/noExplicitAny: mongoose lean type
			(ScrapeJob.find({})
				.sort({ createdAt: -1 })
				.limit(8)
				.lean() as Promise<any[]>),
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
		candidates: Object.fromEntries(
			candidateStats.map((r: { _id: string; count: number }) => [r._id, r.count])
		) as Record<string, number>,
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

/** Import one GitHub star — runs full pipeline, waits, returns the candidate */
const importOneGithubStar = createServerFn({ method: "POST" }).handler(async () => {
	const { connectMongo, RawSource, ScrapeJob, Candidate, Entry } = await import("@updatenight/db");
	const { discoverGitHubStars, runJob } = await import("@updatenight/scraper");
	await connectMongo();

	// Fetch up to 100 stars and find the first one not yet imported
	const stars = await discoverGitHubStars(100);
	let pick: (typeof stars)[0] | null = null;
	for (const star of stars) {
		const alreadyProcessed = await RawSource.findOne({ kind: "github", url: star.url, processed: true }).lean();
		if (alreadyProcessed) continue;
		const alreadyEntry = await Entry.findOne({ homepageUrl: star.url }).lean();
		if (alreadyEntry) continue;
		const alreadyCandidate = await Candidate.findOne({ homepageUrl: star.url, status: { $in: ["pending", "approved"] } }).lean();
		if (alreadyCandidate) continue;
		pick = star;
		break;
	}
	if (!pick) throw new Error("All recent 100 stars already imported");

	const job = await ScrapeJob.create({
		status: "queued",
		sourceKind: "github",
		inputSize: 1,
		extractedCount: 0,
		errors: [],
	});
	const jobId = job._id.toString();

	await RawSource.findOneAndUpdate(
		{ kind: "github", url: pick.url },
		{
			$set: { ref: jobId, processed: false },
			$setOnInsert: { kind: "github", url: pick.url, rawText: pick.rawText },
		},
		{ upsert: true }
	);

	await runJob(jobId);

	const updatedJob = await ScrapeJob.findById(jobId).lean();
	// biome-ignore lint/suspicious/noExplicitAny: mongoose lean
	const candidate = await Candidate.findOne({ jobId: job._id }).lean() as any;

	return {
		jobId,
		status: (updatedJob as { status?: string })?.status ?? "unknown",
		errors: (updatedJob as { errors?: string[] })?.errors ?? [],
		url: pick.url,
		candidate: candidate
			? {
					name: candidate.name,
					kind: candidate.kind,
					confidence: candidate.confidence,
					tagline: candidate.tagline,
					homepageUrl: candidate.homepageUrl,
				}
			: null,
	};
});

/** Discover all GitHub stars → upsert RawSources → run job async */
const triggerGithubScrape = createServerFn({ method: "POST" }).handler(async () => {
	const { connectMongo, RawSource, ScrapeJob } = await import("@updatenight/db");
	const { discoverGitHubStars, runJob } = await import("@updatenight/scraper");
	await connectMongo();

	const candidates = await discoverGitHubStars();
	const job = await ScrapeJob.create({
		status: "queued",
		sourceKind: "github",
		inputSize: candidates.length,
		extractedCount: 0,
		errors: [],
	});
	const jobId = job._id.toString();

	let created = 0;
	for (const c of candidates) {
		const r = await RawSource.findOneAndUpdate(
			{ kind: "github", url: c.url },
			{
				$setOnInsert: {
					kind: "github",
					ref: jobId,
					url: c.url,
					rawText: c.rawText,
					processed: false,
				},
			},
			{ upsert: true, includeResultMetadata: true }
		);
		if (r?.lastErrorObject?.updatedExisting === false) {
			created++;
		} else {
			await RawSource.updateOne(
				{ kind: "github", url: c.url, processed: false },
				{ $set: { ref: jobId } }
			);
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
	models: { RawSource: any; ScrapeJob: any; Candidate: any; News: any },
	// biome-ignore lint/suspicious/noExplicitAny: mongoose models
	runJob: any
) {
	const { RawSource, ScrapeJob, Candidate, News } = models;
	const skipped: string[] = [];
	const MAX_TRIES = 10;

	for (let i = 0; i < MAX_TRIES; i++) {
		const source = await RawSource.findOne({
			kind,
			processed: false,
			...(skipped.length > 0 ? { _id: { $nin: skipped } } : {}),
		}).lean();
		if (!source) throw new Error(`No more unprocessed ${kind} URLs (tried ${i})`);

		const job = await ScrapeJob.create({
			status: "queued",
			sourceKind: kind,
			inputSize: 1,
			extractedCount: 0,
			errors: [],
		});
		const jobId = job._id.toString();

		await RawSource.updateOne({ _id: source._id }, { $set: { ref: jobId } });
		await runJob(jobId);

		const updatedJob = await ScrapeJob.findById(jobId).lean();
		// biome-ignore lint/suspicious/noExplicitAny: mongoose lean
		const candidate = await Candidate.findOne({ jobId: job._id }).lean() as any;
		// biome-ignore lint/suspicious/noExplicitAny: mongoose lean
		const news = await News.findOne({ sourceUrl: source.url }).lean() as any;

		if (candidate || news || (updatedJob as { errors?: string[] })?.errors?.length) {
			return {
				jobId,
				status: (updatedJob as { status?: string })?.status ?? "unknown",
				errors: (updatedJob as { errors?: string[] })?.errors ?? [],
				url: (source as { url?: string }).url ?? "",
				contentType: candidate ? "catalog" : news ? "news" : null,
				// biome-ignore lint/suspicious/noExplicitAny: lean type
				candidate: candidate ? { name: (candidate as any).name, kind: (candidate as any).kind, confidence: (candidate as any).confidence, tagline: (candidate as any).tagline, homepageUrl: (candidate as any).homepageUrl } : null,
				// biome-ignore lint/suspicious/noExplicitAny: lean type
				newsItem: news ? { title: (news as any).title, summary: (news as any).summary, sourceName: (news as any).sourceName, postedAt: (news as any).postedAt?.toISOString() } : null,
			};
		}

		// No output and no errors = already exists or irrelevant URL, try next
		skipped.push(source._id.toString());
	}

	throw new Error(`Could not extract output from first ${MAX_TRIES} ${kind} URLs`);
}

/** Import one Discord URL — ingest channels, try sources until one produces output */
const importOneDiscord = createServerFn({ method: "POST" }).handler(async () => {
	const { connectMongo, RawSource, ScrapeJob, Candidate, News } = await import("@updatenight/db");
	const { ingestAllDiscordChannels, runJob } = await import("@updatenight/scraper");
	await connectMongo();
	await ingestAllDiscordChannels();
	return importOneSource("discord", { RawSource, ScrapeJob, Candidate, News }, runJob);
});

/** Import one Telegram URL — ingest posts, try sources until one produces output */
const importOneTelegram = createServerFn({ method: "POST" }).handler(async () => {
	const { connectMongo, RawSource, ScrapeJob, Candidate, News } = await import("@updatenight/db");
	const { ingestTelegramPosts, runJob } = await import("@updatenight/scraper");
	await connectMongo();
	await ingestTelegramPosts(7);
	return importOneSource("telegram", { RawSource, ScrapeJob, Candidate, News }, runJob);
});

/** Ingest Discord channels → RawSources → claim + run job async */
const triggerDiscordScrape = createServerFn({ method: "POST" }).handler(async () => {
	const { connectMongo } = await import("@updatenight/db");
	const { ingestAllDiscordChannels, claimAndRun } = await import("@updatenight/scraper");
	await connectMongo();
	await ingestAllDiscordChannels();
	const jobId = await claimAndRun("discord");
	return { jobId };
});

/** Ingest Telegram posts → RawSources → claim + run job async */
const triggerTelegramScrape = createServerFn({ method: "POST" }).handler(async () => {
	const { connectMongo } = await import("@updatenight/db");
	const { ingestTelegramPosts, claimAndRun } = await import("@updatenight/scraper");
	await connectMongo();
	await ingestTelegramPosts(7);
	const jobId = await claimAndRun("telegram");
	return { jobId };
});

// ─── Candidate server functions ──────────────────────────────────────────────

interface CandidateFields {
	id: string;
	entryStatus: "draft" | "published";
	name: string;
	slug: string;
	kind: "tool" | "skill" | "mcp";
	tagline: string;
	description: string;
	homepageUrl: string;
	repoUrl: string;
	docsUrl: string;
	installSnippet: string;
	categories: string;
	tags: string;
	pricing: string;
}

const fetchCandidates = createServerFn({ method: "GET" })
	.inputValidator((data: { status: string; page: number }) => data)
	.handler(async ({ data }) => {
		const { connectMongo, Candidate } = await import("@updatenight/db");
		await connectMongo();
		const skip = (data.page - 1) * PAGE_SIZE;
		const filter = { status: data.status };
		const [total, rawCandidates] = await Promise.all([
			Candidate.countDocuments(filter),
			// biome-ignore lint/suspicious/noExplicitAny: mongoose lean type
			(Candidate.find(filter).sort({ createdAt: -1 }).skip(skip).limit(PAGE_SIZE).lean() as Promise<any[]>),
		]);
		return {
			total,
			page: data.page,
			pages: Math.max(1, Math.ceil(total / PAGE_SIZE)),
			// biome-ignore lint/suspicious/noExplicitAny: mongoose lean type
			candidates: rawCandidates.map((c: any) => ({
				_id: c._id.toString(),
				name: c.name ?? "",
				tagline: c.tagline ?? "",
				homepageUrl: c.homepageUrl ?? "",
				kind: (c.kind ?? "tool") as "tool" | "skill" | "mcp",
				confidence: c.confidence ?? 0,
				status: c.status as string,
				createdAt: c.createdAt?.toISOString() ?? "",
				slug: (c.rawData as Record<string, unknown>)?.slug as string ?? c.name?.toLowerCase().replace(/[^a-z0-9]+/g, "-") ?? "",
				description: (c.rawData as Record<string, unknown>)?.description as string ?? "",
				repoUrl: (c.rawData as Record<string, unknown>)?.repoUrl as string ?? "",
				docsUrl: (c.rawData as Record<string, unknown>)?.docsUrl as string ?? "",
				installSnippet: (c.rawData as Record<string, unknown>)?.installSnippet as string ?? "",
				categories: ((c.rawData as Record<string, unknown>)?.categories as string[] ?? []).join(", "),
				tags: ((c.rawData as Record<string, unknown>)?.tags as string[] ?? []).join(", "),
				pricing: (c.rawData as Record<string, unknown>)?.pricing as string ?? "unknown",
				ogImage: (c.rawData as Record<string, unknown>)?.ogImage as string | undefined,
				screenshots: ((c.rawData as Record<string, unknown>)?.screenshots as string[] | undefined) ?? [],
				aiUsage: (c.rawData as Record<string, unknown>)?._aiUsage as { promptTokens: number; completionTokens: number; model: string } | undefined,
			})),
		};
	});

const approveCandidate = createServerFn({ method: "POST" })
	.inputValidator((data: CandidateFields) => data)
	.handler(async ({ data }) => {
		const { connectMongo, Candidate, Entry } = await import("@updatenight/db");
		await connectMongo();
		const candidate = await Candidate.findById(data.id);
		if (!candidate) throw new Error("Not found");
		// biome-ignore lint/suspicious/noExplicitAny: rawData is untyped mixed
		const raw = (candidate.rawData as any) ?? {};
		const slug = data.slug.trim() || data.name.toLowerCase().replace(/[^a-z0-9]+/g, "-");
		try {
			await Entry.create({
				kind: data.kind,
				name: data.name.trim(),
				slug,
				tagline: data.tagline.trim(),
				description: data.description.trim(),
				homepageUrl: data.homepageUrl.trim(),
				repoUrl: data.repoUrl.trim() || undefined,
				docsUrl: data.docsUrl.trim() || undefined,
				installSnippet: data.installSnippet.trim() || undefined,
				categories: data.categories.split(",").map((s) => s.trim()).filter(Boolean),
				tags: data.tags.split(",").map((s) => s.trim()).filter(Boolean),
				pricing: data.pricing,
				status: data.entryStatus,
				sponsored: false,
				featured: false,
				source: { kind: raw.source?.kind ?? "manual" },
				ogImage: raw.ogImage,
				screenshots: raw.screenshots ?? [],
			});
		} catch (err: unknown) {
			if ((err as { code?: number })?.code !== 11_000) throw err;
		}
		candidate.status = "approved";
		await candidate.save();
		return { ok: true };
	});

const rejectCandidate = createServerFn({ method: "POST" })
	.inputValidator((data: { id: string }) => data)
	.handler(async ({ data }) => {
		const { connectMongo, Candidate } = await import("@updatenight/db");
		await connectMongo();
		await Candidate.findByIdAndUpdate(data.id, { status: "rejected" });
		return { ok: true };
	});

const bulkApprove = createServerFn({ method: "POST" })
	.inputValidator((data: { ids: string[]; entryStatus: "draft" | "published" }) => data)
	.handler(async ({ data }) => {
		const { connectMongo, Candidate, Entry } = await import("@updatenight/db");
		await connectMongo();
		let approved = 0;
		for (const id of data.ids) {
			const candidate = await Candidate.findById(id);
			if (!candidate) continue;
			// biome-ignore lint/suspicious/noExplicitAny: rawData is untyped mixed
			const raw = (candidate.rawData as any) ?? {};
			const slug = candidate.name.toLowerCase().replace(/[^a-z0-9]+/g, "-");
			try {
				await Entry.create({
					...raw,
					kind: candidate.kind,
					name: candidate.name,
					slug,
					tagline: candidate.tagline,
					homepageUrl: candidate.homepageUrl,
					status: data.entryStatus,
					source: { kind: raw.source?.kind ?? "manual" },
					sponsored: false,
					featured: false,
				});
			} catch (err: unknown) {
				if ((err as { code?: number })?.code !== 11_000) continue;
			}
			candidate.status = "approved";
			await candidate.save();
			approved++;
		}
		return { ok: true, approved };
	});

const bulkReject = createServerFn({ method: "POST" })
	.inputValidator((data: { ids: string[] }) => data)
	.handler(async ({ data }) => {
		const { connectMongo, Candidate } = await import("@updatenight/db");
		await connectMongo();
		await Candidate.updateMany(
			{ _id: { $in: data.ids } },
			{ $set: { status: "rejected" } }
		);
		return { ok: true };
	});

const deleteCandidate = createServerFn({ method: "POST" })
	.inputValidator((data: { id: string }) => data)
	.handler(async ({ data }) => {
		const { connectMongo, Candidate, RawSource } = await import("@updatenight/db");
		await connectMongo();
		const candidate = await Candidate.findById(data.id).lean();
		if (candidate) {
			// biome-ignore lint/suspicious/noExplicitAny: lean type
			const url = (candidate as any).homepageUrl ?? (candidate as any).repoUrl;
			if (url) {
				await RawSource.updateMany({ url }, { $set: { processed: false } });
			}
		}
		await Candidate.findByIdAndDelete(data.id);
		return { ok: true };
	});

const bulkDeleteCandidates = createServerFn({ method: "POST" })
	.inputValidator((data: { ids: string[] }) => data)
	.handler(async ({ data }) => {
		const { connectMongo, Candidate, RawSource } = await import("@updatenight/db");
		await connectMongo();
		const candidates = await Candidate.find({ _id: { $in: data.ids } }).lean();
		for (const c of candidates) {
			// biome-ignore lint/suspicious/noExplicitAny: lean type
			const url = (c as any).homepageUrl ?? (c as any).repoUrl;
			if (url) await RawSource.updateMany({ url }, { $set: { processed: false } });
		}
		await Candidate.deleteMany({ _id: { $in: data.ids } });
		return { ok: true };
	});

const fetchRawSources = createServerFn({ method: "GET" })
	.inputValidator((data: { kind: string; processed: string; page: number }) => data)
	.handler(async ({ data }) => {
		const { connectMongo, RawSource } = await import("@updatenight/db");
		await connectMongo();
		const filter: Record<string, unknown> = {};
		if (data.kind !== "all") filter.kind = data.kind;
		if (data.processed !== "all") filter.processed = data.processed === "true";
		const skip = (data.page - 1) * PAGE_SIZE;
		const [total, rawSources] = await Promise.all([
			RawSource.countDocuments(filter),
			// biome-ignore lint/suspicious/noExplicitAny: mongoose lean type
			(RawSource.find(filter).sort({ createdAt: -1 }).skip(skip).limit(PAGE_SIZE).lean() as Promise<any[]>),
		]);
		return {
			total,
			page: data.page,
			pages: Math.max(1, Math.ceil(total / PAGE_SIZE)),
			// biome-ignore lint/suspicious/noExplicitAny: mongoose lean type
			sources: rawSources.map((s: any) => ({
				_id: s._id.toString(),
				kind: s.kind as string,
				url: s.url as string,
				processed: s.processed as boolean,
				createdAt: s.createdAt?.toISOString() ?? "",
			})),
		};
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

// ─── Route ───────────────────────────────────────────────────────────────────

export const Route = createFileRoute("/admin/scrape")({
	loader: () => fetchCandidates({ data: { status: "pending", page: 1 } }),
	component: ScrapeInbox,
});

// ─── Types ───────────────────────────────────────────────────────────────────

type ScrapeStatus = Awaited<ReturnType<typeof fetchScrapeStatus>>;
type TriggerResult = { jobId: string; total?: number; newUrls?: number };
type CandidatePage = Awaited<ReturnType<typeof fetchCandidates>>;
type CandidateRow = CandidatePage["candidates"][number];

type ImportResult = {
	jobId: string;
	status: string;
	errors: string[];
	url: string;
	contentType?: string | null;
	candidate?: { name: string; kind: string; confidence: number; tagline: string; homepageUrl: string } | null;
	newsItem?: { title: string; summary: string; sourceName: string; postedAt?: string } | null;
};

// ─── Helpers ─────────────────────────────────────────────────────────────────

function slugify(text: string) {
	return text.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
}

// Gemini 3.1 Flash Lite pricing (per million tokens)
const PRICE_INPUT_PER_M = 0.25;
const PRICE_OUTPUT_PER_M = 1.50;

function calcCost(usage: { promptTokens: number; completionTokens: number } | undefined): number | null {
	if (!usage) return null;
	return (usage.promptTokens / 1_000_000) * PRICE_INPUT_PER_M
		+ (usage.completionTokens / 1_000_000) * PRICE_OUTPUT_PER_M;
}

function formatCost(usage: { promptTokens: number; completionTokens: number } | undefined): string | null {
	const cost = calcCost(usage);
	if (cost === null) return null;
	if (cost < 0.0001) return "<$0.0001";
	return `$${cost.toFixed(4)}`;
}

function jobStatusVariant(status: string) {
	if (status === "done") return "secondary" as const;
	if (status === "running") return "default" as const;
	if (status === "failed") return "destructive" as const;
	return "outline" as const;
}

// ─── ImportOneResult ─────────────────────────────────────────────────────────

function ImportOneResult({ result, error }: { result: ImportResult | null; error: string | null }) {
	if (!result && !error) return null;
	const failed = !!error || result?.status === "failed";
	return (
		<div className={`mt-3 rounded-md border p-3 text-xs ${failed ? "border-destructive/30 bg-destructive/10 text-destructive" : "border-border bg-muted"}`}>
			{error && <p>{error}</p>}
			{result && (
				<div className="space-y-1">
					<p className="font-mono text-muted-foreground truncate">{result.url}</p>
					{result.candidate && (
						<div className="mt-1 space-y-0.5">
							<div className="flex items-center gap-2 font-medium text-foreground">
								{result.candidate.name}
								<Badge variant="outline">{result.candidate.kind}</Badge>
								<span className="font-normal text-muted-foreground">{Math.round(result.candidate.confidence * 100)}%</span>
							</div>
							<p className="text-muted-foreground">{result.candidate.tagline}</p>
							<p className="text-muted-foreground">{result.candidate.homepageUrl}</p>
						</div>
					)}
					{result.newsItem && (
						<div className="mt-1 space-y-0.5">
							<Badge variant="secondary">news</Badge>
							<p className="font-medium text-foreground">{result.newsItem.title}</p>
							<p className="text-muted-foreground">{result.newsItem.summary}</p>
							<p className="text-muted-foreground">{result.newsItem.sourceName}</p>
						</div>
					)}
					{!result.candidate && !result.newsItem && result.errors.length === 0 && (
						<p className="text-muted-foreground">No output created — check job errors</p>
					)}
					{result.errors.map((e, i) => <p className="text-destructive" key={i}>{e}</p>)}
				</div>
			)}
		</div>
	);
}

// ─── CandidateForm ────────────────────────────────────────────────────────────

interface CandidateFormValues {
	name: string;
	slug: string;
	kind: "tool" | "skill" | "mcp";
	tagline: string;
	description: string;
	homepageUrl: string;
	repoUrl: string;
	docsUrl: string;
	installSnippet: string;
	categories: string;
	tags: string;
	pricing: string;
}

interface CandidateFormProps {
	candidate: CandidateRow;
	saving: boolean;
	error: string | null;
	onApprove: (status: "draft" | "published", values: CandidateFormValues) => void;
	onReject: () => void;
	onDelete: () => void;
	onCancel: () => void;
}

function CandidateForm({ candidate, saving, error, onApprove, onReject, onDelete, onCancel }: CandidateFormProps) {
	const [form, setForm] = useState<CandidateFormValues>({
		name: candidate.name,
		slug: candidate.slug || slugify(candidate.name),
		kind: candidate.kind,
		tagline: candidate.tagline,
		description: candidate.description,
		homepageUrl: candidate.homepageUrl,
		repoUrl: candidate.repoUrl,
		docsUrl: candidate.docsUrl,
		installSnippet: candidate.installSnippet,
		categories: candidate.categories,
		tags: candidate.tags,
		pricing: candidate.pricing,
	});
	const [autoSlug, setAutoSlug] = useState(!candidate.slug);

	function set<K extends keyof CandidateFormValues>(key: K, value: CandidateFormValues[K]) {
		setForm((prev) => ({ ...prev, [key]: value }));
	}

	return (
		<div className="space-y-4">
			{error && (
				<div className="rounded bg-destructive/10 px-3 py-2 text-destructive text-sm">{error}</div>
			)}

			{(candidate.ogImage || (candidate.screenshots && candidate.screenshots.length > 0)) && (
				<div className="flex gap-2 overflow-x-auto">
					{candidate.ogImage && (
						<div className="h-32 shrink-0 overflow-hidden rounded-md">
							<img alt={candidate.name} className="h-full w-auto object-cover" src={candidate.ogImage} />
						</div>
					)}
					{candidate.screenshots?.map((s, i) => (
						<div className="h-32 shrink-0 overflow-hidden rounded-md" key={s}>
							<img alt={`${candidate.name} screenshot ${i + 1}`} className="h-full w-auto object-cover" src={s} />
						</div>
					))}
				</div>
			)}

			{candidate.aiUsage && (
				<div className="flex items-center gap-3 rounded-md bg-foreground/[0.03] px-3 py-2 text-xs text-muted-foreground">
					<span className="font-medium text-foreground">{candidate.aiUsage.model}</span>
					<span>{candidate.aiUsage.promptTokens.toLocaleString()} in</span>
					<span>{candidate.aiUsage.completionTokens.toLocaleString()} out</span>
					<span className="ml-auto font-medium text-foreground">{formatCost(candidate.aiUsage) ?? "—"}</span>
				</div>
			)}

			<div className="grid grid-cols-3 gap-4">
				<div className="flex flex-col gap-1">
					<label className="text-foreground/50 text-xs" htmlFor="cf-kind">Kind</label>
					<NativeSelect id="cf-kind" value={form.kind} onChange={(e) => set("kind", e.target.value as CandidateFormValues["kind"])}>
						<NativeSelectOption value="tool">tool</NativeSelectOption>
						<NativeSelectOption value="skill">skill</NativeSelectOption>
						<NativeSelectOption value="mcp">mcp</NativeSelectOption>
					</NativeSelect>
				</div>
				<div className="flex flex-col gap-1">
					<label className="text-foreground/50 text-xs" htmlFor="cf-pricing">Pricing</label>
					<NativeSelect id="cf-pricing" value={form.pricing} onChange={(e) => set("pricing", e.target.value)}>
						<NativeSelectOption value="free">free</NativeSelectOption>
						<NativeSelectOption value="freemium">freemium</NativeSelectOption>
						<NativeSelectOption value="paid">paid</NativeSelectOption>
						<NativeSelectOption value="open-source">open-source</NativeSelectOption>
						<NativeSelectOption value="unknown">unknown</NativeSelectOption>
					</NativeSelect>
				</div>
				<div className="flex flex-col gap-1">
					<label className="text-foreground/50 text-xs">Confidence</label>
					<div className="flex h-9 items-center">
						<span className="text-foreground text-sm font-medium">{Math.round(candidate.confidence * 100)}%</span>
					</div>
				</div>
			</div>

			<div className="grid grid-cols-2 gap-4">
				<div className="flex flex-col gap-1">
					<label className="text-foreground/50 text-xs" htmlFor="cf-name">Name <span className="text-destructive">*</span></label>
					<Input
						id="cf-name"
						value={form.name}
						onChange={(e) => {
							set("name", e.target.value);
							if (autoSlug) set("slug", slugify(e.target.value));
						}}
					/>
				</div>
				<div className="flex flex-col gap-1">
					<label className="text-foreground/50 text-xs" htmlFor="cf-slug">Slug</label>
					<Input
						id="cf-slug"
						value={form.slug}
						placeholder="auto-generated"
						onChange={(e) => { setAutoSlug(false); set("slug", e.target.value); }}
					/>
				</div>
			</div>

			<div className="flex flex-col gap-1">
				<label className="text-foreground/50 text-xs" htmlFor="cf-tagline">Tagline <span className="text-destructive">*</span></label>
				<Input id="cf-tagline" value={form.tagline} onChange={(e) => set("tagline", e.target.value)} />
			</div>

			<div className="flex flex-col gap-1">
				<label className="text-foreground/50 text-xs" htmlFor="cf-description">Description</label>
				<Textarea id="cf-description" rows={3} className="resize-y" value={form.description} onChange={(e) => set("description", e.target.value)} />
			</div>

			<div className="grid grid-cols-3 gap-4">
				<div className="flex flex-col gap-1">
					<label className="text-foreground/50 text-xs" htmlFor="cf-homepage">Homepage URL <span className="text-destructive">*</span></label>
					<Input id="cf-homepage" type="url" value={form.homepageUrl} onChange={(e) => set("homepageUrl", e.target.value)} />
				</div>
				<div className="flex flex-col gap-1">
					<label className="text-foreground/50 text-xs" htmlFor="cf-repo">Repo URL</label>
					<Input id="cf-repo" type="url" value={form.repoUrl} onChange={(e) => set("repoUrl", e.target.value)} />
				</div>
				<div className="flex flex-col gap-1">
					<label className="text-foreground/50 text-xs" htmlFor="cf-docs">Docs URL</label>
					<Input id="cf-docs" type="url" value={form.docsUrl} onChange={(e) => set("docsUrl", e.target.value)} />
				</div>
			</div>

			<div className="flex flex-col gap-1">
				<label className="text-foreground/50 text-xs" htmlFor="cf-install">Install snippet</label>
				<Textarea id="cf-install" rows={2} className="resize-y font-mono" value={form.installSnippet} onChange={(e) => set("installSnippet", e.target.value)} />
			</div>

			<div className="grid grid-cols-2 gap-4">
				<div className="flex flex-col gap-1">
					<label className="text-foreground/50 text-xs" htmlFor="cf-cats">Categories <span className="text-foreground/30">(comma-separated)</span></label>
					<Input id="cf-cats" value={form.categories} onChange={(e) => set("categories", e.target.value)} placeholder="LLM, RAG, Code Generation" />
				</div>
				<div className="flex flex-col gap-1">
					<label className="text-foreground/50 text-xs" htmlFor="cf-tags">Tags <span className="text-foreground/30">(comma-separated)</span></label>
					<Input id="cf-tags" value={form.tags} onChange={(e) => set("tags", e.target.value)} placeholder="open-source, cli" />
				</div>
			</div>

			<div className="flex items-center justify-between border-t border-border pt-4">
				<div className="flex gap-2">
					<Button size="sm" variant="destructive" type="button" disabled={saving} onClick={onReject}>
						Reject
					</Button>
					<Button size="sm" variant="outline" className="border-destructive/40 text-destructive hover:bg-destructive/10" type="button" disabled={saving} onClick={onDelete}>
						Delete
					</Button>
				</div>
				<div className="flex gap-2">
					<Button size="sm" variant="ghost" type="button" disabled={saving} onClick={onCancel}>
						Cancel
					</Button>
					<Button size="sm" variant="outline" type="button" disabled={saving} onClick={() => onApprove("draft", form)}>
						{saving ? "Saving…" : "Save as Draft"}
					</Button>
					<Button size="sm" type="button" disabled={saving} onClick={() => onApprove("published", form)}>
						{saving ? "Saving…" : "Publish"}
					</Button>
				</div>
			</div>
		</div>
	);
}

// ─── ScrapeInbox ──────────────────────────────────────────────────────────────

function ScrapeInbox() {
	const loaderData = Route.useLoaderData();

	const [tab, setTab] = useState<"pending" | "approved" | "rejected">("pending");
	const [page, setPage] = useState(1);
	const [candidatePage, setCandidatePage] = useState<CandidatePage>(loaderData);
	const [loadingCandidates, setLoadingCandidates] = useState(false);

	const [selected, setSelected] = useState<Set<string>>(new Set());
	const [bulkBusy, setBulkBusy] = useState(false);

	const [dialogCandidate, setDialogCandidate] = useState<CandidateRow | null>(null);
	const [dialogSaving, setDialogSaving] = useState(false);
	const [dialogError, setDialogError] = useState<string | null>(null);

	const [scrapeStatus, setScrapeStatus] = useState<ScrapeStatus | null>(null);
	const [loadingStatus, setLoadingStatus] = useState(false);

	const [importResult, setImportResult] = useState<ImportResult | null>(null);
	const [importError, setImportError] = useState<string | null>(null);
	const [importing, setImporting] = useState(false);

	const [discordImportResult, setDiscordImportResult] = useState<ImportResult | null>(null);
	const [discordImportError, setDiscordImportError] = useState<string | null>(null);
	const [importingDiscord, setImportingDiscord] = useState(false);

	const [telegramImportResult, setTelegramImportResult] = useState<ImportResult | null>(null);
	const [telegramImportError, setTelegramImportError] = useState<string | null>(null);
	const [importingTelegram, setImportingTelegram] = useState(false);

	const [triggering, setTriggering] = useState<string | null>(null);
	const [triggerResult, setTriggerResult] = useState<(TriggerResult & { kind: string }) | null>(null);

	type RawSourcePage = Awaited<ReturnType<typeof fetchRawSources>>;
	const [rawSourcePage, setRawSourcePage] = useState<RawSourcePage | null>(null);
	const [rawSourceKind, setRawSourceKind] = useState("all");
	const [rawSourceProcessed, setRawSourceProcessed] = useState("all");
	const [rawSourcePageNum, setRawSourcePageNum] = useState(1);
	const [loadingRawSources, setLoadingRawSources] = useState(false);

	async function loadRawSources(kind?: string, processed?: string, pageNum?: number) {
		const k = kind ?? rawSourceKind;
		const p = processed ?? rawSourceProcessed;
		const n = pageNum ?? rawSourcePageNum;
		setLoadingRawSources(true);
		try {
			const data = await fetchRawSources({ data: { kind: k, processed: p, page: n } });
			setRawSourcePage(data);
			setRawSourceKind(k);
			setRawSourceProcessed(p);
			setRawSourcePageNum(n);
		} finally {
			setLoadingRawSources(false);
		}
	}

	const { candidates, total, pages } = candidatePage;
	const allIds = candidates.map((c) => c._id);
	const allSelected = allIds.length > 0 && allIds.every((id) => selected.has(id));
	const someSelected = selected.size > 0;

	async function loadCandidates(newTab?: typeof tab, newPage?: number) {
		const t = newTab ?? tab;
		const p = newPage ?? page;
		setLoadingCandidates(true);
		setSelected(new Set());
		try {
			const data = await fetchCandidates({ data: { status: t, page: p } });
			setCandidatePage(data);
			setTab(t);
			setPage(p);
		} finally {
			setLoadingCandidates(false);
		}
	}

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

	async function handleDialogApprove(status: "draft" | "published", values: CandidateFormValues) {
		if (!dialogCandidate) return;
		setDialogSaving(true);
		setDialogError(null);
		try {
			await approveCandidate({ data: { id: dialogCandidate._id, entryStatus: status, ...values } });
			setDialogCandidate(null);
			await loadCandidates();
		} catch (err) {
			setDialogError(err instanceof Error ? err.message : String(err));
		} finally {
			setDialogSaving(false);
		}
	}

	async function handleDialogReject() {
		if (!dialogCandidate) return;
		setDialogSaving(true);
		try {
			await rejectCandidate({ data: { id: dialogCandidate._id } });
			setDialogCandidate(null);
			await loadCandidates();
		} finally {
			setDialogSaving(false);
		}
	}

	async function handleDialogDelete() {
		if (!dialogCandidate) return;
		setDialogSaving(true);
		try {
			await deleteCandidate({ data: { id: dialogCandidate._id } });
			setDialogCandidate(null);
			await loadCandidates();
		} finally {
			setDialogSaving(false);
		}
	}

	async function handleBulkAction(action: "draft" | "published" | "reject" | "delete") {
		const ids = [...selected];
		setBulkBusy(true);
		try {
			if (action === "reject") {
				await bulkReject({ data: { ids } });
			} else if (action === "delete") {
				await bulkDeleteCandidates({ data: { ids } });
			} else {
				await bulkApprove({ data: { ids, entryStatus: action } });
			}
			await loadCandidates();
		} finally {
			setBulkBusy(false);
		}
	}

	function toggleAll() {
		if (allSelected) {
			setSelected(new Set());
		} else {
			setSelected(new Set(allIds));
		}
	}

	function toggleOne(id: string) {
		setSelected((prev) => {
			const next = new Set(prev);
			if (next.has(id)) next.delete(id);
			else next.add(id);
			return next;
		});
	}

	return (
		<div className="max-w-3xl space-y-8">
			{/* ── Scrape triggers ── */}
			<section>
				<h2 className="mb-4 font-medium text-foreground text-sm">Scrape sources</h2>
				<div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
					{/* GitHub */}
					<Card size="sm" className="ring-0 shadow-none bg-foreground/[0.03]">
						<CardHeader>
							<CardTitle className="text-sm">GitHub stars</CardTitle>
							<CardDescription className="text-xs">
								Scrapes your starred repos via GitHub API. AI extracts each as a catalog tool.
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
											await loadCandidates();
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

					{/* Discord */}
					<Card size="sm" className="ring-0 shadow-none bg-foreground/[0.03]">
						<CardHeader>
							<CardTitle className="text-sm">Discord</CardTitle>
							<CardDescription className="text-xs">
								Pulls URLs from all configured channels. AI classifies each as tool or news.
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
											await loadCandidates();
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

					{/* Telegram */}
					<Card size="sm" className="ring-0 shadow-none bg-foreground/[0.03]">
						<CardHeader>
							<CardTitle className="text-sm">Telegram</CardTitle>
							<CardDescription className="text-xs">
								Fetches last 7 days from the Telegram relay. AI classifies each as tool or news.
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
											await loadCandidates();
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


			{/* ── Status ── */}
			<section>
				<div className="mb-4 flex items-center gap-3">
					<h2 className="font-medium text-foreground text-sm">Import status</h2>
					<Button disabled={loadingStatus} onClick={loadStatus} size="sm" variant="outline">
						{loadingStatus ? "Loading…" : "Refresh"}
					</Button>
				</div>
				{scrapeStatus ? (
					<Card size="sm" className="ring-0 shadow-none bg-foreground/[0.03]">
						<CardHeader>
							<div className="grid grid-cols-2 gap-6 text-xs sm:grid-cols-4">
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
									<p className="mb-2 font-medium text-muted-foreground text-xs uppercase tracking-wide">Candidates</p>
									{Object.keys(scrapeStatus.candidates).length === 0 && <p className="text-muted-foreground">none</p>}
									{Object.entries(scrapeStatus.candidates).map(([s, n]) => (
										<p key={s}><span className="text-muted-foreground">{s}:</span> {n}</p>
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
				) : (
					<p className="text-muted-foreground text-sm">Hit Refresh to load status.</p>
				)}
			</section>


			{/* ── Candidate inbox ── */}
			<section>
				{/* Header */}
				<div className="mb-4 flex items-center justify-between">
					<div className="flex items-center gap-3">
						<h2 className="font-medium text-foreground text-sm">Candidate inbox</h2>
						<span className="text-muted-foreground text-xs">{total} total</span>
					</div>
					<ToggleGroup
						onValueChange={(values) => loadCandidates((values[0] ?? "pending") as typeof tab, 1)}
						value={[tab]}
					>
						{(["pending", "approved", "rejected"] as const).map((s) => (
							<ToggleGroupItem key={s} value={s} size="sm" disabled={loadingCandidates}>
								{s}
							</ToggleGroupItem>
						))}
					</ToggleGroup>
				</div>

				{/* Bulk action bar */}
				{someSelected && (
					<div className="mb-3 flex items-center gap-3 rounded-lg bg-foreground/[0.05] px-3 py-2">
						<span className="text-sm text-foreground font-medium">{selected.size} selected</span>
						<div className="flex gap-2 ml-auto">
							<Button size="sm" variant="outline" disabled={bulkBusy} onClick={() => handleBulkAction("draft")}>
								{bulkBusy ? "…" : "Save as Draft"}
							</Button>
							<Button size="sm" disabled={bulkBusy} onClick={() => handleBulkAction("published")}>
								{bulkBusy ? "…" : "Publish"}
							</Button>
							<Button size="sm" variant="destructive" disabled={bulkBusy} onClick={() => handleBulkAction("reject")}>
								{bulkBusy ? "…" : "Reject"}
							</Button>
							<Button size="sm" variant="outline" className="border-destructive/40 text-destructive hover:bg-destructive/10" disabled={bulkBusy} onClick={() => handleBulkAction("delete")}>
								{bulkBusy ? "…" : "Delete"}
							</Button>
						</div>
					</div>
				)}

				{/* Table header */}
				<div className="mb-1 flex items-center gap-3 px-4 py-1.5 text-xs text-muted-foreground">
					<input
						type="checkbox"
						className="h-3.5 w-3.5 shrink-0 accent-primary"
						checked={allSelected}
						onChange={toggleAll}
						aria-label="Select all"
					/>
					<span className="w-12 shrink-0">Kind</span>
					<span className="flex-1">Name / Tagline</span>
					<span className="w-12 text-right shrink-0">Conf.</span>
				</div>

				{/* Rows */}
				<div className={`space-y-1.5 transition-opacity ${loadingCandidates ? "opacity-50 pointer-events-none" : ""}`}>
					{candidates.map((c) => (
						<Card
							key={c._id}
							size="sm"
							className="ring-0 shadow-none bg-foreground/[0.03] cursor-pointer transition-colors hover:bg-foreground/[0.06]"
							onClick={() => { setDialogCandidate(c); setDialogError(null); }}
							onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { setDialogCandidate(c); setDialogError(null); } }}
							role="button"
							tabIndex={0}
						>
							<CardHeader className="flex-row items-center gap-3 py-2">
								{/* biome-ignore lint/a11y/useKeyWithClickEvents: stopPropagation wrapper only */}
								<span onClick={(e) => e.stopPropagation()}>
									<input
										type="checkbox"
										className="h-3.5 w-3.5 shrink-0 accent-primary"
										checked={selected.has(c._id)}
										onChange={() => toggleOne(c._id)}
										aria-label={`Select ${c.name}`}
									/>
								</span>
								{(c.ogImage || c.screenshots?.[0]) && (
									<div className="h-10 w-16 shrink-0 overflow-hidden rounded">
										<img
											alt={c.name}
											className="h-full w-full object-cover"
											src={c.ogImage ?? c.screenshots?.[0]}
										/>
									</div>
								)}
								<span className="w-12 shrink-0">
									<Badge variant="outline" className="text-[10px] px-1.5 py-0">{c.kind}</Badge>
								</span>
								<div className="min-w-0 flex-1">
									<p className="truncate text-sm font-medium text-foreground">{c.name}</p>
									<p className="truncate text-xs text-muted-foreground">{c.tagline}</p>
								</div>
								<span className="shrink-0 text-right text-xs text-muted-foreground">
									{Math.round(c.confidence * 100)}%
									{formatCost(c.aiUsage) && (
										<span className="ml-1.5 text-[10px] text-muted-foreground/60">{formatCost(c.aiUsage)}</span>
									)}
								</span>
							</CardHeader>
						</Card>
					))}
					{candidates.length === 0 && !loadingCandidates && (
						<p className="py-12 text-center text-muted-foreground text-sm">No candidates in this tab.</p>
					)}
				</div>

				{/* Pagination */}
				{pages > 1 && (
					<div className="mt-4 flex items-center justify-between">
						<span className="text-xs text-muted-foreground">
							Page {page} of {pages} · {total} total
						</span>
						<div className="flex items-center gap-1">
							<Button
								size="sm"
								variant="outline"
								disabled={page === 1 || loadingCandidates}
								onClick={() => loadCandidates(undefined, 1)}
							>
								«
							</Button>
							<Button
								size="sm"
								variant="outline"
								disabled={page === 1 || loadingCandidates}
								onClick={() => loadCandidates(undefined, page - 1)}
							>
								‹ Prev
							</Button>
							<Button
								size="sm"
								variant="outline"
								disabled={page === pages || loadingCandidates}
								onClick={() => loadCandidates(undefined, page + 1)}
							>
								Next ›
							</Button>
							<Button
								size="sm"
								variant="outline"
								disabled={page === pages || loadingCandidates}
								onClick={() => loadCandidates(undefined, pages)}
							>
								»
							</Button>
						</div>
					</div>
				)}
			</section>

			{/* ── Candidate detail dialog ── */}
			<Dialog
				open={dialogCandidate !== null}
				onOpenChange={(open) => { if (!open) { setDialogCandidate(null); setDialogError(null); } }}
			>
				<DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
					<DialogHeader>
						<DialogTitle className="flex items-center gap-2">
							{dialogCandidate?.name}
							{dialogCandidate?.homepageUrl && (
								<a
									href={dialogCandidate.homepageUrl}
									target="_blank"
									rel="noopener noreferrer"
									className="text-primary text-xs font-normal hover:underline"
									onClick={(e) => e.stopPropagation()}
								>
									↗
								</a>
							)}
						</DialogTitle>
					</DialogHeader>
					{dialogCandidate && (
						<CandidateForm
							key={dialogCandidate._id}
							candidate={dialogCandidate}
							saving={dialogSaving}
							error={dialogError}
							onApprove={handleDialogApprove}
							onReject={handleDialogReject}
							onDelete={handleDialogDelete}
							onCancel={() => { setDialogCandidate(null); setDialogError(null); }}
						/>
					)}
				</DialogContent>
			</Dialog>


			{/* ── Raw Sources ── */}
			<section>
				<div className="mb-4 flex items-center gap-3">
					<h2 className="font-medium text-foreground text-sm">Raw sources</h2>
					<span className="text-muted-foreground text-xs">Dedup table — processed URLs won't be re-scraped</span>
					<Button
						disabled={loadingRawSources}
						onClick={() => loadRawSources()}
						size="sm"
						variant="outline"
					>
						{rawSourcePage ? "Refresh" : "Load"}
					</Button>
				</div>

				{rawSourcePage && (
					<>
						<div className="mb-3 flex flex-wrap items-center gap-2">
							<div className="flex items-center gap-1.5">
								<label className="text-xs text-muted-foreground" htmlFor="rs-kind">Kind</label>
								<NativeSelect
									id="rs-kind"
									onChange={(e) => loadRawSources(e.target.value, undefined, 1)}
									value={rawSourceKind}
								>
									<NativeSelectOption value="all">all</NativeSelectOption>
									<NativeSelectOption value="github">github</NativeSelectOption>
									<NativeSelectOption value="discord">discord</NativeSelectOption>
									<NativeSelectOption value="telegram">telegram</NativeSelectOption>
									<NativeSelectOption value="text-paste">text-paste</NativeSelectOption>
								</NativeSelect>
							</div>
							<div className="flex items-center gap-1.5">
								<label className="text-xs text-muted-foreground" htmlFor="rs-processed">Processed</label>
								<NativeSelect
									id="rs-processed"
									onChange={(e) => loadRawSources(undefined, e.target.value, 1)}
									value={rawSourceProcessed}
								>
									<NativeSelectOption value="all">all</NativeSelectOption>
									<NativeSelectOption value="true">yes</NativeSelectOption>
									<NativeSelectOption value="false">no</NativeSelectOption>
								</NativeSelect>
							</div>
							<span className="text-xs text-muted-foreground">{rawSourcePage.total} total</span>
							<Button
								className="ml-auto border-destructive/40 text-destructive hover:bg-destructive/10"
								disabled={loadingRawSources}
								onClick={async () => {
									if (!confirm(`Purge all ${rawSourcePage.total} matching raw sources?`)) return;
									await purgeRawSources({ data: { kind: rawSourceKind, processed: rawSourceProcessed } });
									await loadRawSources();
								}}
								size="sm"
								variant="outline"
							>
								Purge all
							</Button>
						</div>

						<div className={`space-y-1 transition-opacity ${loadingRawSources ? "opacity-50 pointer-events-none" : ""}`}>
							{rawSourcePage.sources.map((s) => (
								<div
									className="flex items-center gap-3 rounded-md bg-foreground/[0.03] px-3 py-2 text-xs"
									key={s._id}
								>
									<Badge variant="outline" className="shrink-0 text-[10px] px-1.5 py-0">{s.kind}</Badge>
									<span className={`shrink-0 rounded px-1.5 py-0.5 font-medium ${s.processed ? "bg-emerald-500/15 text-emerald-500" : "bg-yellow-500/15 text-yellow-500"}`}>
										{s.processed ? "done" : "pending"}
									</span>
									<span className="min-w-0 flex-1 truncate font-mono text-muted-foreground">{s.url}</span>
									<div className="flex shrink-0 gap-1">
										{s.processed && (
											<Button
												onClick={async () => { await resetRawSource({ data: { id: s._id } }); await loadRawSources(); }}
												size="sm"
												variant="outline"
												className="h-6 px-2 text-[10px]"
											>
												Reset
											</Button>
										)}
										<Button
											onClick={async () => { await deleteRawSource({ data: { id: s._id } }); await loadRawSources(); }}
											size="sm"
											variant="outline"
											className="h-6 px-2 text-[10px] border-destructive/40 text-destructive hover:bg-destructive/10"
										>
											Delete
										</Button>
									</div>
								</div>
							))}
							{rawSourcePage.sources.length === 0 && !loadingRawSources && (
								<p className="py-8 text-center text-muted-foreground text-sm">No raw sources matching filter.</p>
							)}
						</div>

						{rawSourcePage.pages > 1 && (
							<div className="mt-3 flex items-center justify-between">
								<span className="text-xs text-muted-foreground">Page {rawSourcePageNum} of {rawSourcePage.pages}</span>
								<div className="flex gap-1">
									<Button size="sm" variant="outline" disabled={rawSourcePageNum === 1 || loadingRawSources} onClick={() => loadRawSources(undefined, undefined, rawSourcePageNum - 1)}>‹</Button>
									<Button size="sm" variant="outline" disabled={rawSourcePageNum === rawSourcePage.pages || loadingRawSources} onClick={() => loadRawSources(undefined, undefined, rawSourcePageNum + 1)}>›</Button>
								</div>
							</div>
						)}
					</>
				)}
			</section>
		</div>
	);
}
