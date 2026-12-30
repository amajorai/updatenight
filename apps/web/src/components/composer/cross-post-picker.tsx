"use client";

import {
	type LinkedSocialAccount,
	SOCIAL_LINK_PLATFORM_LABELS,
} from "@updatenight/types/social-links";
import { Checkbox } from "@updatenight/ui/components/checkbox";
import {
	PopoverDrawer,
	PopoverDrawerContent,
	PopoverDrawerTitle,
	PopoverDrawerTrigger,
} from "@updatenight/ui/components/popover-drawer";
import { ChevronDown } from "lucide-react";
import Link from "next/link";
import { useEffect, useRef } from "react";
import { isPicked, pickAccount, useCrossPostChoice } from "./cross-post-choice";

function pillText(picked: LinkedSocialAccount[]): string {
	const [first] = picked;
	if (!first) {
		return "Only here";
	}
	return picked.length === 1
		? `Also on ${SOCIAL_LINK_PLATFORM_LABELS[first.platform]}`
		: `Also on ${picked.length} accounts`;
}

/**
 * The linked accounts a new post goes to as well, one checkbox each. Shows
 * nothing until the member has one linked and the plan for it. The list sits
 * outside the dock, which must not fold while it is open, nor before the focus
 * is back on the pill.
 */
export function CrossPostPicker({
	onHeldChange,
}: {
	onHeldChange: (held: boolean) => void;
}) {
	const { accounts, changed, closed } = useCrossPostChoice();
	const trigger = useRef<HTMLButtonElement>(null);
	const release = useRef(onHeldChange);
	release.current = onHeldChange;
	useEffect(() => () => release.current(false), []);

	if (accounts.length + closed.length === 0) {
		return null;
	}
	const picked = accounts.filter((account) => isPicked(account, changed));
	return (
		<PopoverDrawer
			onOpenChange={(open) => {
				if (open) {
					onHeldChange(true);
				}
			}}
			onOpenChangeComplete={(open) => {
				if (!open) {
					// The list goes only after this, and the focus with it, which
					// would fold the row; a control the person moved on to keeps it.
					const { activeElement } = document;
					if (
						activeElement === document.body ||
						activeElement?.closest("[role=dialog]")
					) {
						trigger.current?.focus({ preventScroll: true });
					}
					onHeldChange(false);
				}
			}}
		>
			<PopoverDrawerTrigger
				className="inline-flex h-8 min-w-0 max-w-full cursor-pointer items-center gap-1.5 rounded-full bg-background pr-2.5 pl-3 text-[13px] text-foreground/65 outline-none transition-colors hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring data-popup-open:text-foreground"
				ref={trigger}
			>
				<span className="truncate">{pillText(picked)}</span>
				<ChevronDown
					aria-hidden="true"
					className="size-3.5 shrink-0 text-foreground/40"
				/>
			</PopoverDrawerTrigger>
			<PopoverDrawerContent
				align="start"
				className="max-h-72 w-72 gap-0 overflow-y-auto rounded-xl p-3"
				drawerClassName="gap-0"
				side="top"
				sideOffset={6}
			>
				<PopoverDrawerTitle className="text-sm">
					Also post to
				</PopoverDrawerTitle>
				<div className="mt-1.5">
					{accounts.map((account) => (
						<label
							className="flex cursor-pointer items-center gap-2.5 py-2 text-[13.5px]"
							htmlFor={`cross-post-${account.id}`}
							key={account.id}
						>
							<Checkbox
								checked={isPicked(account, changed)}
								id={`cross-post-${account.id}`}
								onCheckedChange={(checked) => pickAccount(account.id, checked)}
							/>
							<span className="min-w-0 flex-1 truncate">{account.handle}</span>
							<span className="shrink-0 text-foreground/45 text-xs">
								{SOCIAL_LINK_PLATFORM_LABELS[account.platform]}
							</span>
						</label>
					))}
					{closed.map((account) => (
						<div
							className="flex items-center gap-2.5 py-2 text-[13.5px] text-foreground/55"
							key={account.id}
						>
							<span className="min-w-0 flex-1 truncate">{account.handle}</span>
							<span className="shrink-0 text-xs">Link it again</span>
						</div>
					))}
				</div>
				<p className="mt-1.5 text-foreground/55 text-xs leading-relaxed">
					Text and a link, without photos. Deleting the post here does not
					delete it there.
				</p>
				<Link
					className="mt-2 inline-block py-1 text-[13px] underline underline-offset-4 outline-none hover:text-foreground/70 focus-visible:ring-2 focus-visible:ring-ring"
					href="/account#account-socials"
				>
					Manage linked accounts
				</Link>
			</PopoverDrawerContent>
		</PopoverDrawer>
	);
}
