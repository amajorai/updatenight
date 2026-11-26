import {
	fetchToolRequests,
	markToolRequestReviewed,
} from "@/lib/request-tool-actions";
import { createFileRoute } from "@tanstack/react-router";
import { Badge } from "@updatenight/ui/components/badge";
import { Button } from "@updatenight/ui/components/button";
import {
	Card,
	CardAction,
	CardDescription,
	CardHeader,
	CardTitle,
} from "@updatenight/ui/components/card";
import { useState } from "react";
import { sileo } from "sileo";

const PAGE_SIZE = 20;

interface RequestRow {
	_id: string;
	url: string;
	ogTitle?: string;
	ogDescription?: string;
	ogImage?: string;
	userId?: string;
	note?: string;
	status: string;
	createdAt: string;
}

export const Route = createFileRoute("/admin/requests")({
	loader: () => fetchToolRequests(),
	component: AdminRequests,
});

function statusBadgeClass(status: string) {
	if (status === "reviewed")
		return "border-transparent bg-emerald-500/15 text-emerald-400";
	return "border-transparent bg-muted text-muted-foreground";
}

function formatRequestDate(value: string): string {
	return new Intl.DateTimeFormat("en-US", {
		dateStyle: "short",
		timeStyle: "short",
		timeZone: "UTC",
	}).format(new Date(value));
}

function AdminRequests() {
	const initialItems = Route.useLoaderData() as RequestRow[];
	const [items, setItems] = useState(initialItems);
	const [page, setPage] = useState(1);

	const totalPages = Math.max(1, Math.ceil(items.length / PAGE_SIZE));
	const safePage = Math.min(page, totalPages);
	const paginated = items.slice(
		(safePage - 1) * PAGE_SIZE,
		safePage * PAGE_SIZE,
	);

	async function handleMarkReviewed(id: string) {
		try {
			await markToolRequestReviewed({ data: { id } });
			setItems((prev) =>
				prev.map((r) => (r._id === id ? { ...r, status: "reviewed" } : r)),
			);
		} catch {
			sileo.error({ title: "Failed to update request." });
		}
	}

	return (
		<div className="max-w-4xl">
			<div className="mb-6 flex items-center justify-between">
				<h1 className="font-medium text-foreground text-xl">Tool Requests</h1>
				<span className="text-foreground/40 text-sm">
					{items.filter((r) => r.status === "pending").length} pending ·{" "}
					{items.length} total
				</span>
			</div>

			<div className="space-y-3">
				{paginated.map((r) => (
					<Card
						className="ring-0 shadow-none bg-foreground/[0.03]"
						key={r._id}
						size="sm"
					>
						<CardHeader>
							<div className="flex min-w-0 gap-3">
								{r.ogImage && (
									<img
										alt={r.ogTitle ?? "Preview"}
										className="h-14 w-24 flex-shrink-0 rounded-xl object-cover"
										src={r.ogImage}
									/>
								)}
								<div className="flex min-w-0 flex-col gap-1">
									<div className="flex flex-wrap items-center gap-2">
										<Badge
											className={statusBadgeClass(r.status)}
											variant="outline"
										>
											{r.status}
										</Badge>
										{r.ogTitle ? (
											<CardTitle className="text-sm">{r.ogTitle}</CardTitle>
										) : (
											<span className="text-foreground/40 text-sm truncate max-w-xs">
												{r.url}
											</span>
										)}
									</div>
									<CardDescription className="flex flex-col gap-0.5 text-xs">
										<a
											className="hover:text-foreground truncate transition-colors max-w-xs"
											href={r.url}
											rel="noopener noreferrer"
											target="_blank"
										>
											{r.url}
										</a>
										{r.ogDescription && (
											<span className="line-clamp-2 text-foreground/40">
												{r.ogDescription}
											</span>
										)}
										{r.note && (
											<span className="text-foreground/60 italic">
												"{r.note}"
											</span>
										)}
						<span className="text-foreground/30 mt-0.5">
							{formatRequestDate(r.createdAt)}
											{r.userId && (
												<span className="ml-2 font-mono">{r.userId.slice(-8)}</span>
											)}
										</span>
									</CardDescription>
								</div>
							</div>
							{r.status === "pending" && (
								<CardAction>
									<Button
										onClick={() => handleMarkReviewed(r._id)}
										size="sm"
										variant="ghost"
									>
										Mark reviewed
									</Button>
								</CardAction>
							)}
						</CardHeader>
					</Card>
				))}
				{items.length === 0 && (
					<div className="py-8 text-center text-sm text-foreground/40">
						No requests yet.
					</div>
				)}
			</div>

			{totalPages > 1 && (
				<div className="mt-4 flex items-center justify-between">
					<span className="text-foreground/40 text-xs">
						Page {safePage} of {totalPages} · {items.length} total
					</span>
					<div className="flex items-center gap-1">
						<Button
							disabled={safePage === 1}
							onClick={() => setPage(1)}
							size="sm"
							variant="ghost"
						>
							«
						</Button>
						<Button
							disabled={safePage === 1}
							onClick={() => setPage((p) => p - 1)}
							size="sm"
							variant="ghost"
						>
							‹ Prev
						</Button>
						<Button
							disabled={safePage === totalPages}
							onClick={() => setPage((p) => p + 1)}
							size="sm"
							variant="ghost"
						>
							Next ›
						</Button>
						<Button
							disabled={safePage === totalPages}
							onClick={() => setPage(totalPages)}
							size="sm"
							variant="ghost"
						>
							»
						</Button>
					</div>
				</div>
			)}
		</div>
	);
}
