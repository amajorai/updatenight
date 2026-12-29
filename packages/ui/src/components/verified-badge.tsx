import { BadgeCheck } from "lucide-react";
import type { ComponentProps } from "react";
import { cn } from "../lib/utils";

/**
 * The one look of "Verified" across the site: a sky check, alone beside a
 * name or in a pill with the word. Both only render what they are told; the
 * API decides who is verified.
 */

/** The soft sky of the pill, about 4.5:1 on the page in both themes. */
export const VERIFIED_TINT =
	"bg-sky-500/10 text-sky-700 dark:bg-sky-400/10 dark:text-sky-300";

const verifiedLabel = (domain?: string) =>
	domain ? `Verified on ${domain}` : "Verified";

/** The check alone, for a name on a card, in a list or in a preview. */
export function VerifiedMark({
	className,
	domain,
}: {
	className?: string;
	domain?: string;
}) {
	const label = verifiedLabel(domain);
	return (
		<span
			aria-label={label}
			className="inline-flex shrink-0 align-[-0.15em]"
			data-slot="verified-mark"
			role="img"
			title={label}
		>
			<BadgeCheck
				aria-hidden="true"
				className={cn("size-4 text-sky-600 dark:text-sky-400", className)}
			/>
		</span>
	);
}

/** The pill: the check and the word, with the proven domain when there is one. */
export function VerifiedBadge({
	className,
	domain,
	...props
}: Omit<ComponentProps<"span">, "children"> & { domain?: string }) {
	return (
		<span
			className={cn(
				"inline-flex h-6 min-w-0 max-w-full items-center gap-1 rounded-full px-2.5 font-medium text-[12.5px]",
				VERIFIED_TINT,
				className
			)}
			data-slot="verified-badge"
			{...props}
		>
			<BadgeCheck aria-hidden="true" className="size-3.5 shrink-0" />
			<span className="truncate">
				{domain ? `Verified · ${domain}` : "Verified"}
			</span>
		</span>
	);
}
