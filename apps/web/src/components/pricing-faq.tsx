import { PRICING_FAQ } from "@updatenight/config/pricing-tiers";
import { Card, CardContent } from "@updatenight/ui/components/card";

/** The common questions at the foot of the pricing page. */
export function PricingFaq() {
	return (
		<section>
			<h2 className="mb-4 font-medium text-base text-foreground">
				Common questions
			</h2>
			<div className="space-y-3">
				{PRICING_FAQ.map(({ q, a }) => (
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
