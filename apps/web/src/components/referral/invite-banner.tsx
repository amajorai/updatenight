"use client";

import { cn } from "@updatenight/ui/lib/utils";
import { ArrowRight, Gift, X } from "lucide-react";
import Link from "next/link";
import { NightSky } from "@/src/components/night-sky/night-sky";
import { PAGE_FRAME } from "@/src/components/page-shell";

/**
 * A slim strip at the top of the page for a signed-out visitor who came in
 * through a friend's link. From the growth design handoff. When it shows is
 * decided by `inviteBannerVisible` (src/lib/referral/program.ts).
 */
export function InviteBanner({
	href = "/pricing",
	onClose,
}: {
	href?: string;
	onClose: () => void;
}) {
	return (
		<aside
			aria-label="Invitation from a friend"
			className="relative isolate shrink-0 overflow-hidden text-white"
		>
			<NightSky plain priority seed="invite" />
			<div className={cn(PAGE_FRAME, "relative flex h-11 items-center gap-3")}>
				<span
					aria-hidden="true"
					className="grid size-6 shrink-0 place-items-center rounded-full bg-white/12"
				>
					<Gift className="size-3.5" />
				</span>
				<p className="min-w-0 flex-1 truncate text-[13.5px]">
					<span className="font-semibold">A friend invited you.</span>
					<span className="text-white/80 max-sm:hidden">
						{" "}
						Your first month of Pro is on them.
					</span>
					<span className="text-white/80 sm:hidden">
						{" "}
						First month of Pro free.
					</span>
				</p>
				<Link
					className="inline-flex h-8 shrink-0 items-center gap-1 rounded-full bg-white px-3 font-medium text-[13px] text-[oklch(0.2_0.03_270)] outline-none hover:bg-white/90 focus-visible:ring-2 focus-visible:ring-white/70"
					href={href}
				>
					Claim
					<ArrowRight aria-hidden="true" className="size-3.5" />
				</Link>
				<button
					aria-label="Close"
					className="grid size-8 shrink-0 place-items-center rounded-full text-white/75 outline-none hover:bg-white/10 hover:text-white focus-visible:ring-2 focus-visible:ring-white/70"
					onClick={onClose}
					type="button"
				>
					<X aria-hidden="true" className="size-4" />
				</button>
			</div>
		</aside>
	);
}
