import { EntryBadge } from "@updatenight/ui/components/entry-badge";
import { EntryLogoTile } from "@updatenight/ui/components/entry-card-media";
import { cn } from "@updatenight/ui/lib/utils";
import Link from "next/link";
import { CARD_INLINE_LINK } from "@/src/components/card-inline-link";
import type { EntryMaker } from "@/src/lib/catalog-entry";
import { publisherHref } from "@/src/lib/publisher-counts";

/**
 * The maker of a tool on its card: logo (or its initial), name and the
 * verified mark, the name a link to the maker's profile. It sits above the
 * card's stretched title link, so a click here opens the profile, not the
 * card, and there is never a link inside a link. Where the card already shows
 * the logo, `showLogo={false}` leaves it out, so it is not there twice.
 */
export function MakerLink({
	className,
	maker,
	showLogo = true,
}: {
	className?: string;
	maker: EntryMaker;
	showLogo?: boolean;
}) {
	return (
		<span
			className={cn(
				"flex min-w-0 items-center gap-1.5 text-muted-foreground text-xs",
				className
			)}
		>
			<Link
				className={cn(
					CARD_INLINE_LINK,
					"inline-flex min-w-0 items-center gap-1.5 hover:text-foreground"
				)}
				href={publisherHref(maker.slug)}
			>
				{showLogo && (
					<EntryLogoTile
						className="size-3.5 rounded-full text-[9px]"
						logo={maker.logo}
						name={maker.name}
					/>
				)}
				<span className="sr-only">Made by </span>
				<span className="truncate">{maker.name}</span>
			</Link>
			{maker.verified && (
				<EntryBadge className="h-4 px-1.5" variant="verified" />
			)}
		</span>
	);
}
