"use client";

import type {
	SharedStackItemInput,
	SharedStackSummary,
} from "@updatenight/types/stack";
import { cn } from "@updatenight/ui/lib/utils";
import { Share2 } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { PANEL_ACTION } from "@/src/components/gallery/gallery-classes";
import { ShareStackDialog } from "./share-stack-dialog";

const SIGN_IN_HREF = `/login?redirect=${encodeURIComponent("/cart")}`;

/**
 * "Share stack" in the "Ready for your agent" panel. Signed out it is the
 * way to sign in; with nothing selected it is off and says why.
 */
export function ShareStackAction({
	items,
	onCreated,
	ownerName,
	ready,
	signedIn,
}: {
	/** The selected Stack items, as the entries they stand for. */
	items: SharedStackItemInput[];
	onCreated: (stack: SharedStackSummary) => void;
	ownerName: string | null | undefined;
	/** False until the browser knows whether someone is signed in. */
	ready: boolean;
	signedIn: boolean;
}) {
	const [open, setOpen] = useState(false);
	// A new dialog for every opening, so it starts at the form again.
	const [round, setRound] = useState(0);
	const className = cn(PANEL_ACTION, "w-full");
	const icon = <Share2 aria-hidden="true" className="size-4" />;

	if (ready && !signedIn) {
		return (
			<Link className={className} href={SIGN_IN_HREF}>
				{icon}
				Sign in to share
			</Link>
		);
	}

	return (
		<>
			<button
				className={className}
				disabled={!ready || items.length === 0}
				onClick={() => {
					setRound((value) => value + 1);
					setOpen(true);
				}}
				type="button"
			>
				{icon}
				Share stack
			</button>
			{items.length === 0 && (
				<p className="mt-2 text-center text-muted-foreground text-xs">
					Select at least one item to share.
				</p>
			)}
			<ShareStackDialog
				items={items}
				key={round}
				onCreated={onCreated}
				onOpenChange={setOpen}
				open={open}
				ownerName={ownerName}
			/>
		</>
	);
}
