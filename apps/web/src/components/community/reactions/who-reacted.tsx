"use client";

import type { ReactionPeople, ReactionPeopleAnswer } from "@updatenight/types";
import { buttonVariants } from "@updatenight/ui/components/button";
import {
	PopoverDrawer,
	PopoverDrawerContent,
	PopoverDrawerTitle,
	PopoverDrawerTrigger,
} from "@updatenight/ui/components/popover-drawer";
import { Skeleton } from "@updatenight/ui/components/skeleton";
import { UserAvatar } from "@updatenight/ui/components/user-avatar";
import { cn } from "@updatenight/ui/lib/utils";
import { Users } from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { apiGet } from "@/src/lib/api";
import { problemText } from "@/src/lib/api-error";
import { QUIET } from "../thread/post-actions";

function OneReaction({ count, emoji, others, people }: ReactionPeople) {
	return (
		<section aria-label={`${emoji} ${count}`}>
			<h3 className="flex items-center gap-1.5 font-medium text-[13px] text-foreground/60">
				<span aria-hidden="true" className="text-[17px] leading-none">
					{emoji}
				</span>
				<span className="tabular-nums">{count}</span>
			</h3>
			<ul className="mt-1">
				{people.map(({ handle, name }) => (
					<li key={handle}>
						<Link
							className="-mx-2 flex min-h-10 pointer-coarse:min-h-11 items-center gap-2.5 rounded-lg px-2 outline-none transition-colors hover:bg-foreground/5 focus-visible:ring-2 focus-visible:ring-ring"
							href={`/people/${handle}`}
						>
							<UserAvatar className="size-7" name={name} />
							<span className="min-w-0 truncate font-medium text-[14px] text-foreground">
								{name}
							</span>
							<span className="min-w-8 shrink-[9999] truncate text-[13px] text-foreground/60">
								@{handle}
							</span>
						</Link>
					</li>
				))}
			</ul>
			{others > 0 && (
				<p className="py-1 text-[13px] text-foreground/60">
					{people.length > 0 && "and "}
					{others} {people.length > 0 && "more "}
					{others === 1 ? "person" : "people"}
					{people.length === 0 && " without a public page"}
				</p>
			)}
		</section>
	);
}

type Loaded =
	| { problem: string; state: "failed" }
	| { reactions: ReactionPeople[]; state: "ready" }
	| { state: "loading" };

/** Asked anew each time the list opens, so it is never an old one. */
function ReactionList({ postId }: { postId: string }) {
	const [loaded, setLoaded] = useState<Loaded>({ state: "loading" });

	const load = useCallback(async () => {
		setLoaded({ state: "loading" });
		try {
			const { reactions } = await apiGet<ReactionPeopleAnswer>(
				`/api/community/posts/${postId}/reactions`
			);
			setLoaded({ reactions, state: "ready" });
		} catch (error) {
			setLoaded({
				problem: problemText(error, "Could not load who reacted."),
				state: "failed",
			});
		}
	}, [postId]);

	useEffect(() => {
		load();
	}, [load]);

	if (loaded.state === "loading") {
		return (
			<div aria-label="Loading" className="space-y-3" role="status">
				{["w-40", "w-32", "w-36"].map((width) => (
					<div className="flex items-center gap-2.5" key={width}>
						<Skeleton className="size-7 rounded-full" />
						<Skeleton className={cn("h-3.5", width)} />
					</div>
				))}
			</div>
		);
	}
	if (loaded.state === "failed") {
		return (
			<div className="text-[14px] text-foreground/70" role="alert">
				<p>{loaded.problem}</p>
				<button
					className={cn(
						buttonVariants({ size: "sm", variant: "secondary" }),
						"mt-3 pointer-coarse:h-11"
					)}
					onClick={load}
					type="button"
				>
					Try again
				</button>
			</div>
		);
	}
	if (loaded.reactions.length === 0) {
		return (
			<p className="text-[14px] text-foreground/60">Nobody reacted yet.</p>
		);
	}
	return (
		<div className="space-y-4">
			{loaded.reactions.map((reaction) => (
				<OneReaction key={reaction.emoji} {...reaction} />
			))}
		</div>
	);
}

/** Opens who chose each reaction of a post: people with a public page. */
export function WhoReacted({ postId }: { postId: string }) {
	return (
		<PopoverDrawer>
			<PopoverDrawerTrigger
				aria-label="See who reacted"
				className={cn(
					buttonVariants({ size: "sm", variant: "ghost" }),
					"h-7 pointer-coarse:h-11 pointer-coarse:px-3.5 px-2",
					QUIET
				)}
				title="See who reacted"
			>
				<Users aria-hidden="true" className="size-4" />
			</PopoverDrawerTrigger>
			<PopoverDrawerContent
				align="start"
				className="max-h-80 w-72 gap-3 overflow-y-auto overscroll-contain rounded-2xl p-4"
				collisionPadding={8}
				drawerClassName="content-start gap-3"
				side="bottom"
				sideOffset={6}
			>
				<PopoverDrawerTitle className="text-[15px]">
					Reactions
				</PopoverDrawerTitle>
				<ReactionList postId={postId} />
			</PopoverDrawerContent>
		</PopoverDrawer>
	);
}
