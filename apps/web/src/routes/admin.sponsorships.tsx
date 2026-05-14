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

const PAGE_SIZE = 20;

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

interface SponsorshipRow {
	_id: string;
	entryId: string;
	slot: string;
	startsAt: string;
	endsAt: string;
}

// ---------------------------------------------------------------------------
// Server functions
// ---------------------------------------------------------------------------

const fetchSponsorships = createServerFn({ method: "GET" }).handler(
	async (): Promise<SponsorshipRow[]> => {
		try {
			const { connectMongo, Sponsorship } = await import("@updatenight/db");
			await connectMongo();
			const rawItems = await Sponsorship.find({}).sort({ endsAt: 1 }).lean();
			// biome-ignore lint/suspicious/noExplicitAny: mongoose lean type
			return (rawItems as any[]).map((s) => ({
				_id: s._id.toString(),
				entryId: s.entryId.toString(),
				slot: s.slot as string,
				startsAt: (s.startsAt as Date).toISOString(),
				endsAt: (s.endsAt as Date).toISOString(),
			}));
		} catch {
			return [];
		}
	},
);

// ---------------------------------------------------------------------------
// Route
// ---------------------------------------------------------------------------

export const Route = createFileRoute("/admin/sponsorships")({
	loader: () => fetchSponsorships(),
	component: AdminSponsorships,
});

// ---------------------------------------------------------------------------
// Component
// ---------------------------------------------------------------------------

function AdminSponsorships() {
	const items = Route.useLoaderData();
	const [page, setPage] = useState(1);

	const now = new Date();
	const totalPages = Math.max(1, Math.ceil(items.length / PAGE_SIZE));
	const safePage = Math.min(page, totalPages);
	const paginated = items.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE);

	return (
		<div className="max-w-3xl">
			{/* Header */}
			<div className="mb-6 flex items-center justify-between">
				<h1 className="font-medium text-foreground text-xl">Sponsorships</h1>
				<span className="text-foreground/40 text-sm">{items.length} total</span>
			</div>

			{/* Sponsorship list */}
			<div className="space-y-3">
				{paginated.map((s) => {
					const isActive =
						new Date(s.endsAt) > now && new Date(s.startsAt) <= now;
					return (
						<Card
							key={s._id}
							size="sm"
							className="ring-0 shadow-none bg-foreground/[0.03]"
						>
							<CardHeader>
								<CardTitle className="font-mono text-sm">{s.slot}</CardTitle>
								<CardDescription className="text-xs">
									{new Date(s.startsAt).toLocaleDateString()} —{" "}
									{new Date(s.endsAt).toLocaleDateString()}
								</CardDescription>
								<CardAction>
									<Badge
										className={
											isActive
												? "border-transparent bg-emerald-500/15 text-emerald-400"
												: "border-transparent bg-foreground/10 text-foreground/50"
										}
										variant="outline"
									>
										{isActive ? "active" : "inactive"}
									</Badge>
								</CardAction>
							</CardHeader>
						</Card>
					);
				})}
				{items.length === 0 && (
					<div className="py-8 text-center text-sm text-foreground/40">
						No sponsorships.
					</div>
				)}
			</div>

			{/* Pagination */}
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
