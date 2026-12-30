"use client";

import Link from "next/link";
import { useState } from "react";
import { toast } from "sonner";
import { PANEL_ACTION_SOLID } from "@/src/components/gallery/gallery-classes";
import { authClient } from "@/src/lib/auth-client";
import { connectionMessage } from "@/src/lib/offline/online";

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

/** Opens the billing page of our payment service, or says that it did not. */
function ManageSubscription() {
	const [opening, setOpening] = useState(false);

	async function open() {
		setOpening(true);
		// The answer sends the browser on by itself.
		const failed = await authClient.customer.portal().then(
			({ error }) => Boolean(error),
			() => true
		);
		setOpening(false);
		if (failed) {
			toast.error("The billing page did not open", {
				description: connectionMessage(
					"Please try again. If it keeps failing, write to hello@updatenight.com."
				),
			});
		}
	}

	return (
		<button
			className={PANEL_ACTION_SOLID}
			disabled={opening}
			onClick={open}
			type="button"
		>
			{opening ? "Opening…" : "Manage subscription"}
		</button>
	);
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
		return <ManageSubscription />;
	}
	return null;
}
