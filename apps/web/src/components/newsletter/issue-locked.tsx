"use client";

import { cn } from "@updatenight/ui/lib/utils";
import { Lock } from "lucide-react";
import Link from "next/link";
import {
	PANEL,
	PRIMARY_ACTION,
	SECONDARY_ACTION,
} from "@/src/components/gallery/gallery-classes";
import { authPageHref } from "@/src/hooks/use-auth-page";

/**
 * In place of the picks of a daily issue the reader's plan does not include.
 * A visitor without a session may have the plan, so they are asked to sign
 * in first; a member on the free plan is shown the plans. A client
 * component only because the sign-in address helper lives in a client file.
 */
export function IssueLocked({
	path,
	signedIn,
}: {
	/** The issue's own address, to come back to after signing in. */
	path: string;
	signedIn: boolean;
}) {
	return (
		<div className={cn(PANEL, "mt-12 text-center sm:px-10 sm:py-12")}>
			<span className="mx-auto flex size-11 items-center justify-center rounded-full bg-background text-foreground/70">
				<Lock aria-hidden="true" className="size-5" />
			</span>
			<h2 className="mt-5 font-display font-normal text-[30px] text-foreground leading-none tracking-[-0.01em]">
				The daily digest is for paid plans
			</h2>
			<p className="mx-auto mt-3 max-w-md text-[15px] text-foreground/65 leading-relaxed">
				{signedIn
					? "Your plan has the weekly digest. Every paid plan adds this daily one: the stories and new tools of the day, every evening."
					: "Sign in if your plan includes it. Every paid plan adds the daily digest: the stories and new tools of the day, every evening."}
			</p>
			<div className="mt-6 flex flex-wrap justify-center gap-2">
				{signedIn ? (
					<Link className={PRIMARY_ACTION} href="/pricing">
						See plans
					</Link>
				) : (
					<>
						<Link
							className={PRIMARY_ACTION}
							href={authPageHref("/login", path)}
						>
							Sign in
						</Link>
						<Link
							className={cn(SECONDARY_ACTION, "bg-background")}
							href="/pricing"
						>
							See plans
						</Link>
					</>
				)}
			</div>
		</div>
	);
}
