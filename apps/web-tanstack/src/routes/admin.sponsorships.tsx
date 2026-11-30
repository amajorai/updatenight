import { adminMiddleware } from "@/middleware/auth";
import { createFileRoute } from "@tanstack/react-router";
import { createServerFn } from "@tanstack/react-start";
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

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

interface SponsorshipRow {
	_id: string;
	slot: string;
	status: string;
	companyName?: string;
	websiteUrl?: string;
	startsAt?: string;
	endsAt?: string;
	polarSubscriptionId?: string;
	polarOrderId?: string;
}

interface SlotCounts {
	starter: number;
	newsletter: number;
	platinum: number;
	spotlight: number;
}

// ---------------------------------------------------------------------------
// Server functions
// ---------------------------------------------------------------------------

const fetchSponsorships = createServerFn({ method: "GET" }).middleware([adminMiddleware]).handler(
	async (): Promise<SponsorshipRow[]> => {
		try {
			const { connectMongo, Sponsorship } = await import("@updatenight/db");
			await connectMongo();
			const rawItems = await Sponsorship.find({})
				.sort({ createdAt: -1 })
				.lean();
			// biome-ignore lint/suspicious/noExplicitAny: mongoose lean type
			return (rawItems as any[]).map((s) => ({
				_id: s._id.toString(),
				slot: s.slot as string,
				status: (s.status as string) ?? "pending",
				companyName: s.companyName as string | undefined,
				websiteUrl: s.websiteUrl as string | undefined,
				startsAt: s.startsAt ? (s.startsAt as Date).toISOString() : undefined,
				endsAt: s.endsAt ? (s.endsAt as Date).toISOString() : undefined,
				polarSubscriptionId: s.polarSubscriptionId as string | undefined,
				polarOrderId: s.polarOrderId as string | undefined,
			}));
		} catch {
			return [];
		}
	},
);

const cancelSponsorshipFn = createServerFn({ method: "POST" })
	.middleware([adminMiddleware])
	.inputValidator((data: { id: string }) => data)
	.handler(async ({ data, context }) => {
		const apiUrl = process.env.VITE_SERVER_URL;
		if (!apiUrl) throw new Error("API server URL is not configured");

		const response = await fetch(new URL("/api/admin/sponsorships/bulk-cancel", apiUrl), {
			method: "POST",
			headers: {
				"Content-Type": "application/json",
				cookie: context.headers.get("cookie") ?? "",
				// The API refuses a cookie mutation without a trusted origin.
				// The middleware has already checked this origin.
				origin: context.headers.get("origin") ?? "",
			},
			body: JSON.stringify({ ids: [data.id] }),
		});
		if (!response.ok) throw new Error("Failed to cancel sponsorship");
		return { ok: true };
	});

// ---------------------------------------------------------------------------
// Route
// ---------------------------------------------------------------------------

export const Route = createFileRoute("/admin/sponsorships")({
	loader: () => fetchSponsorships(),
	component: AdminSponsorships,
});

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function slotBadgeClass(slot: string) {
	switch (slot) {
		case "starter":
			return "border-transparent bg-blue-500/15 text-blue-400";
		case "newsletter":
			return "border-transparent bg-purple-500/15 text-purple-400";
		case "platinum":
			return "border-transparent bg-foreground/10 text-foreground/70";
		case "spotlight":
			return "border-transparent bg-emerald-500/15 text-emerald-400";
		default:
			return "border-transparent bg-foreground/10 text-foreground/50";
	}
}

function statusBadgeClass(status: string) {
	switch (status) {
		case "active":
			return "border-transparent bg-emerald-500/15 text-emerald-400";
		case "pending":
			return "border-transparent bg-muted text-muted-foreground";
		case "canceled":
		case "expired":
			return "border-transparent bg-foreground/10 text-foreground/40";
		default:
			return "border-transparent bg-foreground/10 text-foreground/40";
	}
}

function truncate(str: string | undefined, len = 12): string {
	if (!str) return "—";
	return str.length > len ? `${str.slice(0, len)}…` : str;
}

function formatSponsorDate(value: string): string {
	return new Intl.DateTimeFormat("en-US", {
		dateStyle: "medium",
		timeZone: "UTC",
	}).format(new Date(value));
}

// ---------------------------------------------------------------------------
// Component
// ---------------------------------------------------------------------------

function AdminSponsorships() {
	const initialItems = Route.useLoaderData();
	const [items, setItems] = useState(initialItems);
	const [page, setPage] = useState(1);
	const [cancelingId, setCancelingId] = useState<string | null>(null);

	const counts: SlotCounts = items.reduce(
		(acc, s) => {
			const key = s.slot as keyof SlotCounts;
			if (key in acc) acc[key] += 1;
			return acc;
		},
		{ starter: 0, newsletter: 0, platinum: 0, spotlight: 0 },
	);

	const totalPages = Math.max(1, Math.ceil(items.length / PAGE_SIZE));
	const safePage = Math.min(page, totalPages);
	const paginated = items.slice(
		(safePage - 1) * PAGE_SIZE,
		safePage * PAGE_SIZE,
	);

	async function handleCancel(id: string) {
		setCancelingId(id);
		try {
			await cancelSponsorshipFn({ data: { id } });
			setItems((previous) => previous.map((item) =>
				item._id === id ? { ...item, status: "canceled" } : item,
			));
			sileo.success({ title: "Sponsorship canceled" });
		} catch (error) {
			sileo.error({
				title: error instanceof Error ? error.message : "Failed to cancel sponsorship",
			});
		} finally {
			setCancelingId(null);
		}
	}

	return (
		<div className="max-w-4xl">
			<div className="mb-6 flex items-center justify-between">
				<h1 className="font-medium text-foreground text-xl">Sponsorships</h1>
				<span className="text-foreground/40 text-sm">{items.length} total</span>
			</div>

			<div className="mb-6 flex flex-wrap gap-2">
				{(
					[
						{ key: "starter", label: "Starter", cls: "bg-blue-500/15 text-blue-400" },
						{ key: "newsletter", label: "Newsletter", cls: "bg-purple-500/15 text-purple-400" },
						{ key: "platinum", label: "Platinum", cls: "bg-foreground/10 text-foreground/70" },
						{ key: "spotlight", label: "Spotlight", cls: "bg-emerald-500/15 text-emerald-400" },
					] as const
				).map(({ key, label, cls }) => (
					<Badge
						className={`border-transparent ${cls}`}
						key={key}
						variant="outline"
					>
						{label}: {counts[key]}
					</Badge>
				))}
			</div>

			<div className="space-y-3">
				{paginated.map((s) => (
					<Card
						className="ring-0 shadow-none bg-foreground/[0.03]"
						key={s._id}
						size="sm"
					>
						<CardHeader>
							<div className="flex min-w-0 flex-col gap-1">
								<div className="flex flex-wrap items-center gap-2">
									<Badge
										className={slotBadgeClass(s.slot)}
										variant="outline"
									>
										{s.slot}
									</Badge>
									<Badge
										className={statusBadgeClass(s.status)}
										variant="outline"
									>
										{s.status}
									</Badge>
									{s.companyName ? (
										<CardTitle className="text-sm">{s.companyName}</CardTitle>
									) : (
										<span className="text-foreground/40 text-sm">
											Pending setup
										</span>
									)}
								</div>
								<CardDescription className="flex flex-wrap gap-x-4 gap-y-0.5 text-xs">
									{s.websiteUrl && (
										<a
											className="hover:text-foreground truncate transition-colors"
											href={s.websiteUrl}
											rel="noopener noreferrer"
											target="_blank"
										>
											{s.websiteUrl}
										</a>
									)}
										{s.startsAt && (
											<span>
												{formatSponsorDate(s.startsAt)}
												{s.endsAt && ` — ${formatSponsorDate(s.endsAt)}`}
										</span>
									)}
									{(s.polarSubscriptionId ?? s.polarOrderId) && (
										<span className="font-mono text-foreground/30">
											{truncate(s.polarSubscriptionId ?? s.polarOrderId)}
										</span>
									)}
								</CardDescription>
							</div>
							{(s.status === "active" || s.status === "pending") && (
								<CardAction>
									<Button
										disabled={cancelingId === s._id}
										onClick={() => handleCancel(s._id)}
										size="sm"
										variant="ghost"
									>
										{cancelingId === s._id ? "Canceling…" : "Cancel"}
									</Button>
								</CardAction>
							)}
						</CardHeader>
					</Card>
				))}
				{items.length === 0 && (
					<div className="py-8 text-center text-sm text-foreground/40">
						No sponsorships.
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
