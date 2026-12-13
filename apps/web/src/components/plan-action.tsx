"use client";

import Link from "next/link";
import { PANEL_ACTION_SOLID } from "@/src/components/gallery/gallery-classes";
import { authClient } from "@/src/lib/auth-client";

export type PlanActionKind = "manage" | "upgrade" | null;

/**
 * What the Plan panel on /account offers: a way up from free, a way to manage
 * a paid plan, and nothing when the plan could not be read.
 */
export function planActionFor(tier: string): PlanActionKind {
	if (tier === "free") {
		return "upgrade";
	}
	if (tier === "unavailable" || tier === "") {
		return null;
	}
	return "manage";
}

export function PlanAction({ tier }: { tier: string }) {
	const action = planActionFor(tier);
	if (action === "upgrade") {
		return (
			<Link className={PANEL_ACTION_SOLID} href="/pricing">
				Upgrade
			</Link>
		);
	}
	if (action === "manage") {
		return (
			<button
				className={PANEL_ACTION_SOLID}
				onClick={async () => {
					await authClient.customer.portal();
				}}
				type="button"
			>
				Manage subscription
			</button>
		);
	}
	return null;
}
