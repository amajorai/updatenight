"use client";

import type { CSSProperties, ReactNode } from "react";
import { type DealView, dealOutbound } from "@/src/lib/deals";

const SERVER_URL = process.env.NEXT_PUBLIC_SERVER_URL ?? "";

/**
 * Count the click and forget it: a body-less POST is a simple request (no
 * CORS preflight) and keepalive lets it finish after the tab opens. A
 * failure never blocks the visitor.
 */
function recordClick(dealId: string) {
	try {
		fetch(`${SERVER_URL}/api/deals/${encodeURIComponent(dealId)}/click`, {
			method: "POST",
			keepalive: true,
			credentials: "omit",
		}).catch(() => undefined);
	} catch {
		// Old browsers without keepalive: the link still opens.
	}
}

/**
 * The outbound deal link. Opens the deal (or its affiliate link) in a new
 * tab, counts the click, and is marked sponsored when paid or affiliate.
 */
export function DealLink({
	children,
	className,
	deal,
	label,
	style,
}: {
	children: ReactNode;
	className?: string;
	deal: Pick<DealView, "_id" | "affiliateUrl" | "dealUrl" | "featured">;
	label?: string;
	style?: CSSProperties;
}) {
	const { href, rel } = dealOutbound(deal);
	return (
		<a
			aria-label={label}
			className={className}
			href={href}
			onClick={() => recordClick(deal._id)}
			rel={rel}
			style={style}
			target="_blank"
		>
			{children}
		</a>
	);
}
