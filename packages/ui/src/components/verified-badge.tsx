import { BadgeCheck } from "lucide-react";
import { cn } from "../lib/utils";
import { Badge, type BadgeProps } from "./badge";

/**
 * The one look of "Verified" across the site: a sky check, alone beside a
 * name or in a badge with the word. Both only render what they are told; the
 * API decides who is verified.
 */

/** The sky of the check, 3:1 or better on the page in both themes. */
export const VERIFIED_INK = "text-sky-600 dark:text-sky-400";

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
				className={cn("size-4", VERIFIED_INK, className)}
			/>
		</span>
	);
}

/** The badge: the check and the word, with the proven domain when there is one. */
export function VerifiedBadge({
	className,
	domain,
	size = "page",
	...props
}: Omit<BadgeProps, "children" | "icon" | "mark" | "tone" | "variant"> & {
	domain?: string;
}) {
	return (
		<Badge
			className={cn("max-w-full", className)}
			data-slot="verified-badge"
			mark={
				<BadgeCheck
					aria-hidden="true"
					className={cn("size-[18px] shrink-0", VERIFIED_INK)}
				/>
			}
			size={size}
			{...props}
		>
			{domain ? `Verified · ${domain}` : "Verified"}
		</Badge>
	);
}
