import { createFileRoute } from "@tanstack/react-router";
import { createServerFn } from "@tanstack/react-start";
import type { SponsorshipRow } from "@updatenight/ui/components/admin/sponsorships/sponsorships-columns";
import {
	type SponsorshipsApi,
	SponsorshipsView,
} from "@updatenight/ui/components/admin/sponsorships/sponsorships-view";
import { runForEachId } from "@updatenight/ui/lib/admin/action-result";
import { adminMiddleware } from "@/middleware/auth";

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
				entryId: s.entryId ? String(s.entryId) : null,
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

// This app cancels one sponsorship per call and has no approve function.
const sponsorshipsApi: SponsorshipsApi = {
	bulkCancel: (ids) =>
		runForEachId(
			ids,
			(id) => cancelSponsorshipFn({ data: { id } }),
			"Failed to cancel sponsorship"
		),
	fetchAll: () => fetchSponsorships(),
};

function AdminSponsorships() {
	return (
		<SponsorshipsView api={sponsorshipsApi} items={Route.useLoaderData()} />
	);
}
