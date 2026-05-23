"use client";

import { Badge } from "@updatenight/ui/components/badge";
import { Button } from "@updatenight/ui/components/button";
import {
	Card,
	CardAction,
	CardDescription,
	CardHeader,
	CardTitle,
} from "@updatenight/ui/components/card";
import Image from "next/image";
import { useMemo, useState } from "react";
import { sileo } from "sileo";
import { markToolRequestReviewedAction } from "./actions";

const PAGE_SIZE = 20;

export interface RequestRow {
	_id: string;
	createdAt: string;
	note?: string;
	ogDescription?: string;
	ogImage?: string;
	ogTitle?: string;
	status: string;
	url: string;
	userId?: string;
}

function statusBadgeClass(status: string) {
	if (status === "reviewed") {
		return "border-transparent bg-emerald-500/15 text-emerald-400";
	}
	return "border-transparent bg-muted text-muted-foreground";
}

export function RequestsList({ initialItems }: { initialItems: RequestRow[] }) {
	const [items, setItems] = useState(initialItems);
	const [page, setPage] = useState(1);

	const totalPages = Math.max(1, Math.ceil(items.length / PAGE_SIZE));
	const safePage = Math.min(page, totalPages);
	const paginated = items.slice(
		(safePage - 1) * PAGE_SIZE,
		safePage * PAGE_SIZE
	);
	const pendingCount = useMemo(
		() => items.filter((r) => r.status === "pending").length,
		[items]
	);

	async function handleMarkReviewed(id: string) {
		try {
			await markToolRequestReviewedAction(id);
			setItems((prev) =>
				prev.map((r) => (r._id === id ? { ...r, status: "reviewed" } : r))
			);
		} catch {
			sileo.error({ title: "Failed to update request." });
		}
	}

	return (
		<>
			<div className="mb-6 flex items-center justify-between">
				<h1 className="font-medium text-foreground text-xl">Tool Requests</h1>
				<span className="text-foreground/40 text-sm">
					{pendingCount} pending · {items.length} total
				</span>
			</div>

			<div className="space-y-3">
				{paginated.map((r) => (
					<Card
						className="bg-foreground/[0.03] shadow-none ring-0"
						key={r._id}
						size="sm"
					>
						<CardHeader>
							<div className="flex min-w-0 gap-3">
								{r.ogImage && (
									<Image
										alt={r.ogTitle ?? "Preview"}
										className="h-14 w-24 flex-shrink-0 rounded-xl object-cover"
										height={56}
										src={r.ogImage}
										unoptimized
										width={96}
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
											<span className="max-w-xs truncate text-foreground/40 text-sm">
												{r.url}
											</span>
										)}
									</div>
									<CardDescription className="flex flex-col gap-0.5 text-xs">
										<a
											className="max-w-xs truncate transition-colors hover:text-foreground"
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
										<span className="mt-0.5 text-foreground/30">
											{new Date(r.createdAt).toLocaleString()}
											{r.userId && (
												<span className="ml-2 font-mono">
													{r.userId.slice(-8)}
												</span>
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
					<div className="py-8 text-center text-foreground/40 text-sm">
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
		</>
	);
}
