import { Badge } from "@updatenight/ui/components/badge";
import { buttonVariants } from "@updatenight/ui/components/button";
import {
	Card,
	CardContent,
	CardHeader,
	CardTitle,
} from "@updatenight/ui/components/card";
import { CheckCircle, Star } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { PageHeader } from "@/src/components/page-header";
import { PageShell } from "@/src/components/page-shell";
import { getServerSession } from "@/src/lib/auth-server";
import {
	getPurchaseConfirmation,
	type PurchaseConfirmation,
} from "@/src/lib/purchase-confirmation";
import { serverFetch } from "@/src/lib/server-api";
import { NO_INDEX } from "@/src/lib/site";

export const metadata: Metadata = {
	robots: NO_INDEX,
	title: "Welcome",
	description: "Check your purchase status and start exploring the catalog.",
};

interface ApiSubscription {
	status?: string;
	tier?: string;
}

async function fetchSubscription(): Promise<PurchaseConfirmation> {
	try {
		const session = await getServerSession();
		if (!session) {
			return { status: "pending" };
		}
		const sub = await serverFetch<ApiSubscription>("/api/billing/subscription");
		return getPurchaseConfirmation(sub);
	} catch {
		return { status: "pending" };
	}
}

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
		href: "/directory",
		description: "Browse everything in one place.",
	},
] as const;

export default async function SuccessPage() {
	// Checkout brings a signed-in buyer here. A visitor has paid for nothing,
	// so "Payment received" would be false: sign in first, then come back.
	if (!(await getServerSession())) {
		redirect("/login?redirect=%2Fsuccess");
	}
	const confirmation = await fetchSubscription();
	const tier = confirmation.status === "active" ? confirmation.tier : null;
	const tierLabel = tier ? (TIER_LABEL[tier] ?? tier) : "Pending activation";
	const isLifetime = tier === "lifetime";
	let confirmationMessage =
		"We're confirming your payment. Refresh this page in a moment to check your plan.";
	if (isLifetime) {
		confirmationMessage =
			"Your lifetime access is active. Welcome to the founding cohort.";
	} else if (tier) {
		confirmationMessage = `Your ${tierLabel} plan is active and ready to use.`;
	}

	return (
		<PageShell width="narrow">
			<PageHeader
				className="mb-4"
				eyebrow={
					<span className="inline-flex items-center gap-1.5">
						<CheckCircle aria-hidden="true" className="size-3.5" />
						Payment confirmed
					</span>
				}
				subtitle={confirmationMessage}
				title={tier ? "You're in." : "Payment received."}
			/>
			<div className="mb-8 flex items-center gap-2">
				<Badge variant="secondary">{tierLabel}</Badge>
				{isLifetime && <Badge variant="outline">Founding Member</Badge>}
			</div>

			{isLifetime && (
				<Card className="mb-6 border-foreground/20">
					<CardContent className="flex items-start gap-3 py-4">
						<Star className="mt-0.5 size-4 shrink-0 text-foreground" />
						<div>
							<p className="mb-1 font-medium text-foreground text-sm">
								Founding Member
							</p>
							<p className="text-muted-foreground text-sm leading-relaxed">
								You're one of the first 500 people to back Update Night. Your
								access never expires: no renewals, no price changes. Thank you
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
						<div className="flex items-center justify-between gap-4" key={href}>
							<div>
								<p className="font-medium text-foreground text-sm">{label}</p>
								<p className="text-muted-foreground text-xs">{description}</p>
							</div>
							<Link
								className={buttonVariants({ size: "sm", variant: "outline" })}
								href={href}
							>
								Go
							</Link>
						</div>
					))}
				</CardContent>
			</Card>
		</PageShell>
	);
}
