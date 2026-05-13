import { createFileRoute } from "@tanstack/react-router";
import { createServerFn } from "@tanstack/react-start";

const fetchSponsorships = createServerFn({ method: "GET" }).handler(
	async () => {
		try {
			const { connectMongo, Sponsorship } = await import("@updatenight/db");
			await connectMongo();
			const rawItems = await Sponsorship.find({}).sort({ endsAt: 1 }).lean();
			// biome-ignore lint/suspicious/noExplicitAny: mongoose lean type
			return (rawItems as any[]).map((s) => ({
				_id: s._id.toString(),
				entryId: s.entryId.toString(),
				slot: s.slot,
				startsAt: s.startsAt.toISOString(),
				endsAt: s.endsAt.toISOString(),
			}));
		} catch {
			return [];
		}
	},
);

export const Route = createFileRoute("/admin/sponsorships")({
	loader: () => fetchSponsorships(),
	component: AdminSponsorships,
});

function AdminSponsorships() {
	const items = Route.useLoaderData();
	const now = new Date();

	return (
		<div>
			<h1 className="mb-6 font-medium text-foreground text-xl">Sponsorships</h1>
			<div className="space-y-2">
				{items.map((s) => {
					const isActive =
						new Date(s.endsAt) > now && new Date(s.startsAt) <= now;
					return (
						<div
							className="flex items-center gap-3 rounded-md bg-foreground/5 px-4 py-3"
							key={s._id}
						>
							<span
								className={`shrink-0 rounded px-2 py-0.5 text-xs ${
									isActive
										? "bg-emerald-500/15 text-emerald-400"
										: "bg-foreground/10 text-foreground/40"
								}`}
							>
								{isActive ? "active" : "inactive"}
							</span>
							<span className="font-mono text-foreground/40 text-xs">
								{s.slot}
							</span>
							<span className="ml-auto text-foreground/30 text-xs tabular-nums">
								{new Date(s.startsAt).toLocaleDateString()} —{" "}
								{new Date(s.endsAt).toLocaleDateString()}
							</span>
						</div>
					);
				})}
				{items.length === 0 && (
					<div className="py-8 text-center text-sm text-foreground/40">
						No sponsorships.
					</div>
				)}
			</div>
		</div>
	);
}
