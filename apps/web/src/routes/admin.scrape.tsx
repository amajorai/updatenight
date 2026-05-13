import { createFileRoute } from "@tanstack/react-router";
import { createServerFn } from "@tanstack/react-start";
import { useState } from "react";

const fetchCandidates = createServerFn({ method: "GET" })
	.inputValidator((data: { status?: string }) => data)
	.handler(async ({ data }) => {
		try {
			const { connectMongo, Candidate } = await import("@updatenight/db");
			await connectMongo();
			const status = data.status ?? "pending";
			const candidates = await Candidate.find({ status })
				.sort({ createdAt: -1 })
				.limit(50)
				.lean();
			return candidates.map((c) => ({
				_id: c._id.toString(),
				name: c.name,
				tagline: c.tagline,
				homepageUrl: c.homepageUrl,
				kind: c.kind,
				confidence: c.confidence,
				status: c.status,
				createdAt: c.createdAt.toISOString(),
			}));
		} catch {
			return [];
		}
	});

export const Route = createFileRoute("/admin/scrape")({
	loader: () => fetchCandidates({ data: { status: "pending" } }),
	component: ScrapeInbox,
});

function ScrapeInbox() {
	const candidates = Route.useLoaderData();
	const [tab, setTab] = useState<"pending" | "approved" | "rejected">(
		"pending",
	);

	return (
		<div>
			<div className="mb-6 flex items-center justify-between">
				<h1 className="font-medium text-foreground text-xl">Scrape inbox</h1>
				<div className="flex gap-2">
					{(["pending", "approved", "rejected"] as const).map((s) => (
						<button
							className={`rounded px-3 py-1.5 text-xs transition-colors ${tab === s ? "bg-[#F5C518] font-medium text-black" : "bg-foreground/8 text-foreground/60 hover:text-foreground"}`}
							key={s}
							onClick={() => setTab(s)}
							type="button"
						>
							{s}
						</button>
					))}
				</div>
			</div>

			<div className="space-y-2">
				{candidates.map((c) => (
					<div className="rounded-md bg-foreground/5 p-4" key={c._id}>
						<div className="flex items-start justify-between gap-3">
							<div className="min-w-0 flex-1">
								<div className="mb-1 flex items-center gap-2">
									<span className="text-foreground/40 text-xs uppercase">
										{c.kind}
									</span>
									<span className="text-foreground/30 text-xs tabular-nums">
										{Math.round(c.confidence * 100)}%
									</span>
								</div>
								<h3 className="mb-0.5 font-medium text-sm text-foreground">
									{c.name}
								</h3>
								<p className="line-clamp-2 text-foreground/60 text-xs">
									{c.tagline}
								</p>
								<a
									className="mt-1 inline-block max-w-xs truncate text-[#F5C518] text-xs hover:underline"
									href={c.homepageUrl}
									rel="noopener noreferrer"
									target="_blank"
								>
									{c.homepageUrl}
								</a>
							</div>
							{c.status === "pending" && (
								<div className="flex shrink-0 gap-2">
									<button
										className="rounded bg-emerald-500/15 px-3 py-1.5 text-emerald-400 text-xs transition-colors hover:bg-emerald-500/25"
										onClick={async () => {
											await fetch(`/api/admin/candidates/${c._id}/approve`, {
												method: "POST",
											});
											window.location.reload();
										}}
										type="button"
									>
										Approve
									</button>
									<button
										className="rounded bg-red-500/15 px-3 py-1.5 text-red-400 text-xs transition-colors hover:bg-red-500/25"
										onClick={async () => {
											await fetch(`/api/admin/candidates/${c._id}/reject`, {
												method: "POST",
											});
											window.location.reload();
										}}
										type="button"
									>
										Reject
									</button>
								</div>
							)}
						</div>
					</div>
				))}
				{candidates.length === 0 && (
					<div className="py-8 text-center text-sm text-foreground/40">
						No candidates in this tab.
					</div>
				)}
			</div>
		</div>
	);
}
