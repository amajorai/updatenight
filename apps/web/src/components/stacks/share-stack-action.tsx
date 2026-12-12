"use client";

import type {
	SharedStackItemInput,
	SharedStackSummary,
} from "@updatenight/types/stack";
import { cn } from "@updatenight/ui/lib/utils";
import { Share2 } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { SECONDARY_ACTION } from "@/src/components/gallery/gallery-classes";
import { YOUR_STACK_PATH } from "@/src/lib/stack-redirects";
import { ShareStackDialog } from "./share-stack-dialog";

const SIGN_IN_HREF = `/login?redirect=${encodeURIComponent(YOUR_STACK_PATH)}`;

/**
 * "Share as a page" on Your stack. Signed out it is the way to sign in; with
 * nothing selected it is off and, where `hint` is on, says why.
 */
export function ShareStackAction({
	className,
	hint = true,
	items,
	label = "Share as a page",
	onCreated,
	ownerName,
	ready,
	signedIn,
}: {
	className?: string;
	/** Whether to say under the button why it is off. */
	hint?: boolean;
	/** The selected stack items, as the entries they stand for. */
	items: SharedStackItemInput[];
	label?: string;
	onCreated: (stack: SharedStackSummary) => void;
	ownerName: string | null | undefined;
	/** False until the browser knows whether someone is signed in. */
	ready: boolean;
	signedIn: boolean;
}) {
	const [open, setOpen] = useState(false);
	// A new dialog for every opening, so it starts at the form again.
	const [round, setRound] = useState(0);
	const classes = cn(SECONDARY_ACTION, "w-full", className);
	const icon = <Share2 aria-hidden="true" className="size-4" />;

	if (ready && !signedIn) {
		return (
			<Link className={classes} href={SIGN_IN_HREF}>
				{icon}
				Sign in to share
			</Link>
		);
	}

	return (
		<>
			<button
				className={classes}
				disabled={!ready || items.length === 0}
				onClick={() => {
					setRound((value) => value + 1);
					setOpen(true);
				}}
				type="button"
			>
				{icon}
				{label}
			</button>
			{hint && items.length === 0 && (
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
