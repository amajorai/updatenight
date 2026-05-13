import { createFileRoute, Link } from "@tanstack/react-router";
import { createServerFn } from "@tanstack/react-start";
import { useState } from "react";

const fetchFoundingCount = createServerFn({ method: "GET" }).handler(
	async () => {
		try {
			const { connectMongo, Subscription } = await import("@updatenight/db");
			await connectMongo();
			const count = await Subscription.countDocuments({
				tier: "lifetime",
				status: "active",
			});
			return { count };
		} catch {
			return { count: 0 };
		}
	},
);

export const Route = createFileRoute("/pricing")({
	loader: () => fetchFoundingCount(),
	head: () => ({
		meta: [
			{ title: "Pricing — Update Night" },
			{
				name: "description",
				content:
					"Free public catalog. Pro plan from S$9/mo or S$99/yr for unlimited semantic search and personal library.",
			},
		],
	}),
	component: PricingPage,
});

const TIERS = [
	{
		name: "Free",
		monthly: { price: "S$0", subtext: null },
		yearly: { price: "S$0", subtext: null },
		period: "",
		description: "Browse the full catalog. No account needed.",
		features: [
			"Full catalog browse",
			"News timeline",
			"3 semantic searches per day",
			"5 library saves",
		],
		cta: "Start free",
		ctaHref: "/login",
		accent: false,
	},
	{
		name: "Pro",
		monthly: { price: "S$11", subtext: "S$0.36/day" },
		yearly: { price: "S$99", subtext: "S$0.27/day — save 25%" },
		period: "/mo",
		description: "Unlimited search and library. Stack your tools.",
		features: [
			"Everything in Free",
			"Unlimited semantic search",
			"Unlimited library saves",
			"Full comparisons (when V2 ships)",
			"Stack alerts (V2)",
			"Curated For You (V2)",
		],
		cta: "Get Pro",
		ctaHref: "/login",
		accent: true,
	},
	{
		name: "Studio",
		monthly: { price: "S$33", subtext: "S$1.09/day" },
		yearly: { price: "S$299", subtext: "S$0.82/day — save 24%" },
		period: "/mo",
		description: "Pro plus API access and advanced filters.",
		features: [
			"Everything in Pro",
			"API access",
			"Advanced filters and exports",
			"Priority semantic search",
			"Early access to new directories",
		],
		cta: "Get Studio",
		ctaHref: "/login",
		accent: false,
	},
] as const;

function PricingPage() {
	const { count } = Route.useLoaderData();
	const remaining = 500 - count;
	const [billing, setBilling] = useState<"monthly" | "yearly">("yearly");

	return (
		<div className="container mx-auto max-w-5xl px-4 py-12">
			<div className="mb-12 text-center">
				<h1 className="mb-3 font-medium text-3xl text-foreground">
					Simple pricing
				</h1>
				<p className="mb-6 font-medium text-3xl text-foreground/40">
					Cancel any time.
				</p>
				<div className="inline-flex items-center rounded-md bg-foreground/8 p-1">
					<button
						className={`rounded px-4 py-1.5 font-medium text-sm transition-colors ${billing === "monthly" ? "bg-background text-foreground shadow-sm" : "text-foreground/50 hover:text-foreground/80"}`}
						onClick={() => setBilling("monthly")}
						type="button"
					>
						Monthly
					</button>
					<button
						className={`rounded px-4 py-1.5 font-medium text-sm transition-colors ${billing === "yearly" ? "bg-background text-foreground shadow-sm" : "text-foreground/50 hover:text-foreground/80"}`}
						onClick={() => setBilling("yearly")}
						type="button"
					>
						Yearly
						<span className="ml-1.5 rounded bg-[#F5C518]/20 px-1.5 py-0.5 text-[#F5C518] text-xs">
							save ~25%
						</span>
					</button>
				</div>
			</div>

			{/* Founding Lifetime banner */}
			{remaining > 0 && (
				<div className="mb-10 rounded-md bg-[#F5C518]/8 p-6 text-center">
					<div className="mb-1 font-medium text-[#F5C518] text-sm">
						Founding Lifetime — S$149 one-time
					</div>
					<p className="mb-3 text-sm text-foreground/60">
						Permanent Pro access. Founding badge. Only{" "}
						<span className="text-foreground tabular-nums">{remaining}</span> of{" "}
						<span className="tabular-nums">500</span> spots left.
					</p>
					<Link
						className="inline-flex items-center rounded bg-[#F5C518] px-5 py-2 font-medium text-black text-sm transition-colors hover:bg-[#F5C518]/90"
						to="/login"
					>
						Claim lifetime access
					</Link>
				</div>
			)}

			{/* Tier cards */}
			<div className="mb-8 grid grid-cols-1 gap-4 md:grid-cols-3">
				{TIERS.map((tier) => {
					const priceData =
						billing === "monthly" ? tier.monthly : tier.yearly;
					const periodLabel =
						tier.name === "Free"
							? ""
							: billing === "monthly"
								? "/mo"
								: "/yr";

					return (
						<div
							className={`rounded-md p-6 ${tier.accent ? "bg-[#F5C518]/8 ring-1 ring-[#F5C518]/30" : "bg-foreground/5"}`}
							key={tier.name}
						>
							<div className="mb-4">
								<h2 className="mb-1 font-medium text-base text-foreground">
									{tier.name}
								</h2>
								<div className="flex items-baseline gap-1">
									<span className="font-medium text-2xl text-foreground tabular-nums">
										{priceData.price}
									</span>
									{periodLabel && (
										<span className="text-sm text-foreground/50">
											{periodLabel}
										</span>
									)}
								</div>
								{priceData.subtext && (
									<div className="mt-0.5 text-foreground/40 text-xs tabular-nums">
										{priceData.subtext}
									</div>
								)}
								<p className="mt-2 text-foreground/50 text-xs">
									{tier.description}
								</p>
							</div>
							<ul className="mb-6 space-y-1.5">
								{tier.features.map((f) => (
									<li
										className="flex items-start gap-2 text-foreground/70 text-xs"
										key={f}
									>
										<span className="mt-0.5 text-[#F5C518]">✓</span>
										{f}
									</li>
								))}
							</ul>
							<Link
								className={`block w-full rounded py-2 text-center font-medium text-sm transition-colors ${tier.accent ? "bg-[#F5C518] text-black hover:bg-[#F5C518]/90" : "bg-foreground/8 text-foreground hover:bg-foreground/15"}`}
								to={tier.ctaHref as "/login"}
							>
								{tier.cta}
							</Link>
						</div>
					);
				})}
			</div>

			{/* Project Pack */}
			<div className="mb-10 flex flex-col items-start justify-between gap-4 rounded-md bg-foreground/5 p-5 sm:flex-row sm:items-center">
				<div>
					<h3 className="mb-0.5 font-medium text-sm text-foreground">
						Project Pack — S$19 one-time
					</h3>
					<p className="text-foreground/50 text-xs">
						30 days of Pro. No auto-renew. Good for project sprints.
					</p>
				</div>
				<Link
					className="shrink-0 rounded bg-foreground/10 px-4 py-2 font-medium text-foreground text-xs transition-colors hover:bg-foreground/20"
					to="/login"
				>
					Buy now
				</Link>
			</div>

			{/* FAQ */}
			<section>
				<h2 className="mb-4 font-medium text-base text-foreground">
					Common questions
				</h2>
				<div className="space-y-4">
					{[
						{
							q: "Monthly vs yearly — what's the difference?",
							a: "Same features either way. Yearly saves ~25% and covers server costs more predictably. Monthly is flexible with no long-term commitment.",
						},
						{
							q: "What is the refund policy?",
							a: "Full refund within 7 days, no questions asked. Email hello@updatenight.com.",
						},
						{
							q: "Will the catalog ever go behind a paywall?",
							a: "No. The catalog and news timeline are always free and public. The paywall is on the experience layer: search beyond 3/day, unlimited saves, and future features.",
						},
						{
							q: "Can I cancel any time?",
							a: "Yes. Cancel from your account page. Access continues until the end of the billing period.",
						},
						{
							q: "Do I need an account to browse?",
							a: "No. The catalog is fully public. You need an account only to save entries, use semantic search beyond 3/day, or access Pro features.",
						},
					].map(({ q, a }) => (
						<div className="rounded-md bg-foreground/5 p-4" key={q}>
							<h3 className="mb-1 font-medium text-sm text-foreground">{q}</h3>
							<p className="text-sm text-foreground/60 leading-relaxed">{a}</p>
						</div>
					))}
				</div>
			</section>
		</div>
	);
}
