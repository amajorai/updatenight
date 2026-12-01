import { Card, CardContent } from "@updatenight/ui/components/card";

const FAQ = [
	{
		q: "Monthly vs yearly: what's the difference?",
		a: "Same features either way. Yearly saves ~25% and covers server costs more predictably. Monthly is flexible with no long-term commitment.",
	},
	{
		q: "What is the refund policy?",
		a: "Full refund within 7 days, no questions asked. Email hello@updatenight.com.",
	},
	{
		q: "Will the catalog ever go behind a paywall?",
		a: "No. The catalog and news timeline are always free and public. The paywall is on the experience layer: search beyond 3/day, AI chats beyond 5/day, unlimited saves, and future features.",
	},
	{
		q: "Can I cancel any time?",
		a: "Yes. Cancel from your account page. Access continues until the end of the billing period.",
	},
	{
		q: "Do I need an account to browse?",
		a: "No. The catalog is fully public. You need an account only to save entries, use semantic search beyond 3/day, or access Pro features.",
	},
] as const;

/** The common questions at the foot of the pricing page. */
export function PricingFaq() {
	return (
		<section>
			<h2 className="mb-4 font-medium text-base text-foreground">
				Common questions
			</h2>
			<div className="space-y-3">
				{FAQ.map(({ q, a }) => (
					<Card key={q} size="sm">
						<CardContent>
							<p className="mb-1 font-medium text-foreground text-sm">{q}</p>
							<p className="text-muted-foreground text-sm leading-relaxed">
								{a}
							</p>
						</CardContent>
					</Card>
				))}
			</div>
		</section>
	);
}
