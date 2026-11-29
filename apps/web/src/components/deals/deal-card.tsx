import { Badge } from "@updatenight/ui/components/badge";
import { DealCode } from "@/src/components/deals/deal-code";
import { DealLink } from "@/src/components/deals/deal-link";
import { DealShare } from "@/src/components/deals/deal-share";
import {
	countryName,
	type DealView,
	dealMerchant,
	formatDealDate,
} from "@/src/lib/deals";

const TIER_LABELS = {
	hero: "Hero",
	pass: "Deal Pass",
	featured: "Featured",
} as const;

/** Merchant logo, or the first letter of the name when there is none. */
function MerchantMark({ logo, name }: { logo?: string; name: string }) {
	if (logo) {
		return (
			// biome-ignore lint/performance/noImgElement: logos come from any host at any size; a plain img keeps the card light
			<img
				alt=""
				className="size-10 shrink-0 rounded-lg border border-border bg-background object-contain"
				height={40}
				loading="lazy"
				src={logo}
				width={40}
			/>
		);
	}
	return (
		<span
			aria-hidden="true"
			className="inline-flex size-10 shrink-0 items-center justify-center rounded-lg border border-border bg-muted font-medium text-foreground text-sm"
		>
			{name.slice(0, 1).toUpperCase()}
		</span>
	);
}

function countriesLabel(countries: string[]): string {
	if (countries.length === 0) {
		return "";
	}
	const names = countries.map((code) => countryName(code.toUpperCase()));
	if (names.length <= 3) {
		return names.join(", ");
	}
	return `${names.slice(0, 3).join(", ")} and ${names.length - 3} more`;
}

/**
 * One deal: merchant, headline, discount, code with a copy button,
 * countries, end date and the paid badge. `shareUrl` is the absolute URL
 * the share menu offers for this deal.
 */
export function DealCard({
	deal,
	shareUrl,
}: {
	deal: DealView;
	shareUrl: string;
}) {
	const merchant = dealMerchant(deal);
	const tier = deal.featured === "none" ? null : TIER_LABELS[deal.featured];
	const countries = countriesLabel(deal.countries);
	const ends = formatDealDate(deal.endsAt);

	return (
		<article className="group/card relative flex flex-col gap-3 rounded-xl border border-border bg-card p-4 text-card-foreground transition-colors hover:bg-accent">
			<div className="flex items-start gap-3">
				<MerchantMark logo={merchant.logo} name={merchant.name} />
				<div className="min-w-0 flex-1">
					<p className="truncate font-medium text-foreground text-sm">
						{merchant.name}
					</p>
					<div className="mt-1 flex flex-wrap items-center gap-1.5">
						{typeof deal.discountPercent === "number" && (
							<Badge variant="brand">{deal.discountPercent}% off</Badge>
						)}
						{tier && <Badge variant="outline">{tier}</Badge>}
					</div>
				</div>
				<DealShare
					label={`Share the ${merchant.name} deal`}
					text={`${merchant.name}: ${deal.headline}`}
					url={shareUrl}
				/>
			</div>

			<h3 className="text-pretty font-medium text-foreground text-sm">
				<DealLink
					className="rounded-sm underline-offset-2 outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring"
					deal={deal}
				>
					{deal.headline}
				</DealLink>
			</h3>

			{deal.code && <DealCode code={deal.code} />}

			<dl className="mt-auto grid gap-1 text-muted-foreground text-xs">
				{countries && (
					<div className="flex gap-1">
						<dt className="sr-only">Valid in</dt>
						<dd className="truncate">{countries}</dd>
					</div>
				)}
				{ends && (
					<div className="flex gap-1">
						<dt>Ends</dt>
						<dd>
							<time dateTime={deal.endsAt}>{ends}</time>
						</dd>
					</div>
				)}
			</dl>
		</article>
	);
}
