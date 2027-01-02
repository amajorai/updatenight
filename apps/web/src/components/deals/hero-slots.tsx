import { EntryLogoImage } from "@updatenight/ui/components/entry-logo-image";
import { cn } from "@updatenight/ui/lib/utils";
import { ArrowUpRight, Plus } from "lucide-react";
import { DealLink } from "@/src/components/deals/deal-link";
import { NightSky } from "@/src/components/night-sky/night-sky";
import {
	countryName,
	type DealView,
	dealMerchant,
	HERO_SLOTS_PER_COUNTRY,
} from "@/src/lib/deals";

function Discount({ deal }: { deal: DealView }) {
	if (deal.discountPercent) {
		return (
			<span className="un-display flex items-start text-white leading-[0.8]">
				<span className="text-[64px] sm:text-[72px]">
					{deal.discountPercent}
				</span>
				<span className="mt-1 flex flex-col text-[22px] leading-[0.9]">
					<span>%</span>
					<span className="font-semibold text-[13px] tracking-normal">OFF</span>
				</span>
			</span>
		);
	}
	return null;
}

function Banner({ deal }: { deal: DealView }) {
	const merchant = dealMerchant(deal);
	return (
		<DealLink
			className="group/hero relative isolate flex h-[168px] w-[84vw] max-w-[380px] shrink-0 snap-start flex-col justify-between overflow-hidden rounded-2xl p-4 pb-10 outline-none ring-1 ring-white/10 transition-transform hover:-translate-y-0.5 focus-visible:ring-2 focus-visible:ring-ring sm:w-auto sm:max-w-none"
			deal={deal}
		>
			{/* The room under the words is for the horizon. */}
			<NightSky seed={deal._id} />
			<div className="relative flex items-center gap-2.5">
				<span className="grid size-9 place-items-center overflow-hidden rounded-[10px] bg-white font-semibold text-[15px] text-black">
					{merchant.logo ? (
						<EntryLogoImage
							className="size-full object-cover"
							fallback={merchant.name.charAt(0).toUpperCase()}
							src={merchant.logo}
						/>
					) : (
						merchant.name.charAt(0).toUpperCase()
					)}
				</span>
				<span className="min-w-0">
					<span className="block truncate font-semibold text-[15px] text-white">
						{merchant.name}
					</span>
					<span className="block font-medium text-[11px] text-white/75 uppercase tracking-wider">
						Campaign hero
					</span>
				</span>
				<ArrowUpRight
					aria-hidden="true"
					className="ml-auto size-4 text-white/75 transition-transform group-hover/hero:translate-x-0.5 group-hover/hero:-translate-y-0.5 group-hover/hero:text-white"
				/>
			</div>
			<div className="relative flex items-end justify-between gap-3">
				<p className="line-clamp-2 max-w-[52%] font-medium text-[14px] text-white/80 leading-snug">
					{deal.headline}
				</p>
				<Discount deal={deal} />
			</div>
		</DealLink>
	);
}

function OpenSlot({
	country,
	left,
	price,
}: {
	country: string;
	left: number;
	price: string;
}) {
	return (
		<a
			className="group/open flex h-[168px] w-[84vw] max-w-[380px] shrink-0 snap-start flex-col justify-between rounded-2xl border border-foreground/20 border-dashed bg-background p-4 outline-none transition-colors hover:border-foreground/40 focus-visible:ring-2 focus-visible:ring-ring sm:w-auto sm:max-w-none"
			href="#owners"
		>
			<span className="grid size-9 place-items-center rounded-[10px] bg-foreground/[0.06] text-foreground/60 transition-colors group-hover/open:bg-foreground group-hover/open:text-background">
				<Plus aria-hidden="true" className="size-4" />
			</span>
			<div>
				<p className="font-semibold text-[15px] text-foreground">
					Your banner here
				</p>
				<p className="text-[13.5px] text-foreground/60 leading-snug">
					{left} of {HERO_SLOTS_PER_COUNTRY} hero spots left in{" "}
					{countryName(country)}. {price} for the whole sale.
				</p>
			</div>
		</a>
	);
}

/**
 * The paid "Campaign hero" banners for the chosen country: up to three, with
 * open spots shown as an invitation to book one. Each banner counts its
 * click and opens the deal.
 */
export function HeroSlots({
	className,
	country,
	deals,
	price,
}: {
	className?: string;
	country: string;
	/** Hero deals of the campaign that work in the country, in page order. */
	deals: readonly DealView[];
	/** Absent while the spots cannot be bought: then no open spot is offered. */
	price?: string;
}) {
	const shown = deals.slice(0, HERO_SLOTS_PER_COUNTRY);
	const left = price ? HERO_SLOTS_PER_COUNTRY - shown.length : 0;
	return (
		<div
			className={cn(
				"-mx-3 flex snap-x snap-mandatory gap-3 overflow-x-auto px-3 pb-1 [scrollbar-width:none] sm:mx-0 sm:grid sm:grid-cols-3 sm:overflow-visible sm:px-0",
				className
			)}
		>
			{shown.map((deal) => (
				<Banner deal={deal} key={deal._id} />
			))}
			{price && left > 0 && (
				<OpenSlot country={country} left={left} price={price} />
			)}
		</div>
	);
}
