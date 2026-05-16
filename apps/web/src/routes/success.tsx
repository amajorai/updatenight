import { createFileRoute, Link } from "@tanstack/react-router";
import { createServerFn } from "@tanstack/react-start";
import { CheckCircle, Star } from "lucide-react";
import { authMiddleware } from "@/middleware/auth";
import { Badge } from "@updatenight/ui/components/badge";
import { buttonVariants } from "@updatenight/ui/components/button";
import {
	Card,
	CardContent,
	CardHeader,
	CardTitle,
} from "@updatenight/ui/components/card";

const fetchSubscription = createServerFn({ method: "GET" })
	.middleware([authMiddleware])
	.handler(async ({ context }) => {
		try {
			const { connectMongo, Subscription } = await import("@updatenight/db");
			await connectMongo();
			const userSub = context.session
				? await Subscription.findOne({
						userId: context.session.user.id,
						status: "active",
					}).lean()
				: null;
			// biome-ignore lint/suspicious/noExplicitAny: mongoose lean
			const sub = userSub as any;
			return {
				tier: (sub?.tier ?? null) as
					| "free"
					| "pro"
					| "studio"
					| "lifetime"
					| null,
			};
		} catch {
			return { tier: null };
		}
	});

export const Route = createFileRoute("/success")({
	loader: () => fetchSubscription(),
	validateSearch: (search) => ({
		checkout_id: search.checkout_id as string | undefined,
	}),
	component: SuccessPage,
});

const TIER_LABEL: Record<string, string> = {
	free: "Free",
	pro: "Pro",
	studio: "Studio",
	lifetime: "Lifetime",
};

const NEXT_STEPS = [
	{
		label: "Start searching",
		href: "/search",
		description: "Semantic search across the full catalog.",
	},
	{
		label: "Build your library",
		href: "/library",
		description: "Save tools, track what you use.",
	},
	{
		label: "Explore the catalog",
		href: "/tools",
		description: "Browse everything in one place.",
	},
] as const;

function SuccessPage() {
	const { tier } = Route.useLoaderData();
	const tierLabel = tier ? (TIER_LABEL[tier] ?? tier) : "Pro";
	const isLifetime = tier === "lifetime";

	return (
		<div className="container mx-auto max-w-lg px-4 py-16">
			<div className="mb-8 flex flex-col items-center gap-3 text-center">
				<CheckCircle className="size-12 text-foreground" />
				<h1 className="font-semibold text-3xl text-foreground tracking-tight">
					You're in.
				</h1>
				<div className="flex items-center gap-2">
					<Badge variant="secondary">{tierLabel}</Badge>
					{isLifetime && (
						<Badge variant="outline">Founding Member</Badge>
					)}
				</div>
				<p className="text-muted-foreground">
					{isLifetime
						? "Your lifetime access is active. Welcome to the founding cohort."
						: `Your ${tierLabel} plan is active and ready to use.`}
				</p>
			</div>

			{isLifetime && (
				<Card className="mb-6 border-foreground/20">
					<CardContent className="flex items-start gap-3 py-4">
						<Star className="mt-0.5 size-4 shrink-0 text-foreground" />
						<div>
							<p className="mb-1 font-medium text-sm text-foreground">
								Founding Member
							</p>
							<p className="text-muted-foreground text-sm leading-relaxed">
								You're one of the first 500 people to back Update Night. Your
								access never expires — no renewals, no price changes. Thank you
								for believing early.
							</p>
						</div>
					</CardContent>
				</Card>
			)}

			<Card>
				<CardHeader>
					<CardTitle className="text-base">What's next</CardTitle>
				</CardHeader>
				<CardContent className="space-y-3">
					{NEXT_STEPS.map(({ label, href, description }) => (
						<div
							className="flex items-center justify-between gap-4"
							key={href}
						>
							<div>
								<p className="font-medium text-sm text-foreground">{label}</p>
								<p className="text-muted-foreground text-xs">{description}</p>
							</div>
							<Link
								className={buttonVariants({ size: "sm", variant: "outline" })}
								to={href}
							>
								Go
							</Link>
						</div>
					))}
				</CardContent>
			</Card>
		</div>
	);
}
