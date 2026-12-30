"use client";

import type { PostActivity, PostActivityPerson } from "@updatenight/types";
import {
	Credenza,
	CredenzaContent,
	CredenzaDescription,
	CredenzaHeader,
	CredenzaTitle,
} from "@updatenight/ui/components/credenza";
import { UserAvatar } from "@updatenight/ui/components/user-avatar";
import { cn } from "@updatenight/ui/lib/utils";
import { BarChart3, ChevronRight, Heart } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { FollowToggle } from "@/src/components/follows/follow-toggle";
import {
	pillClass,
	QUIET_LINK,
} from "@/src/components/gallery/gallery-classes";
import { apiGet } from "@/src/lib/api";
import { followPagePath, postStatsPath } from "@/src/lib/follows";
import { hiddenLikersNote, postActivityApiPath } from "@/src/lib/post-insights";

const number = new Intl.NumberFormat("en-US");

function Liker({ person }: { person: PostActivityPerson }) {
	return (
		<li className="flex items-center gap-3">
			<Link
				className="flex min-w-0 flex-1 items-center gap-3 rounded-lg outline-none focus-visible:ring-2 focus-visible:ring-ring"
				href={followPagePath("person", person.handle)}
			>
				<span className="relative shrink-0">
					<UserAvatar className="size-10" name={person.name} />
					<span className="absolute -right-1 -bottom-1 grid size-5 place-items-center rounded-full bg-popover">
						<Heart
							aria-hidden="true"
							className="size-3.5 fill-rose-500 text-rose-500"
						/>
					</span>
				</span>
				<span className="min-w-0">
					<span className="block truncate font-medium text-[15px] text-foreground">
						{person.name}
					</span>
					<span className="block truncate text-[13.5px] text-foreground/55">
						{person.summary || `@${person.handle}`}
					</span>
				</span>
			</Link>
			{!person.own && (
				<FollowToggle
					initial={{
						followed: person.followed,
						followers: 0,
						following: null,
						own: person.own,
					}}
					kind="person"
					name={person.name}
					targetKey={person.handle}
				/>
			)}
		</li>
	);
}

const ROW =
	"flex items-center justify-between gap-3 text-[15px] text-foreground";

/** The counts and the likers, once they are loaded. */
function ActivityBody({
	activity,
	id,
	loading,
	onMore,
}: {
	activity: PostActivity;
	id: string;
	loading: boolean;
	onMore: () => void;
}) {
	const note = hiddenLikersNote(activity.hidden);
	return (
		<>
			<div className="space-y-1">
				<p className={cn(ROW, "min-h-10")}>
					<span className="flex items-center gap-2.5">
						<Heart aria-hidden="true" className="size-4.5" />
						Likes
					</span>
					<span className="tabular-nums">{number.format(activity.likes)}</span>
				</p>
				<Link
					className={cn(
						ROW,
						"min-h-10 pointer-coarse:min-h-11 rounded-lg outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring"
					)}
					href={postStatsPath(id)}
				>
					<span className="flex items-center gap-2.5">
						<BarChart3 aria-hidden="true" className="size-4.5" />
						Insights
					</span>
					<span className="flex items-center gap-1 tabular-nums">
						{number.format(activity.views)}{" "}
						{activity.views === 1 ? "view" : "views"}
						<ChevronRight aria-hidden="true" className="size-4" />
					</span>
				</Link>
			</div>
			<section aria-label="Liked by" className="space-y-4">
				<h3 className="font-medium text-[14px] text-foreground/60">Liked by</h3>
				{activity.likes === 0 && (
					<p className="text-[14px] text-foreground/55">No likes yet.</p>
				)}
				{activity.items.length > 0 && (
					<ul className="space-y-4">
						{activity.items.map((person) => (
							<Liker key={person.handle} person={person} />
						))}
					</ul>
				)}
				{activity.items.length < activity.total && (
					<button
						className={pillClass(false, "pointer-coarse:min-h-11")}
						disabled={loading}
						onClick={onMore}
						type="button"
					>
						{loading ? "Loading..." : "Show more"}
					</button>
				)}
				{note && <p className="text-[13.5px] text-foreground/50">{note}</p>}
			</section>
		</>
	);
}

/**
 * "View activity" and the sheet it opens: the post, its likes and views, and
 * who liked it, each with a Follow button. For the post's author only; a
 * dialog on iPad and desktop, a drawer of half the screen on phones.
 */
export function PostActivityButton({
	className,
	id,
	preview,
}: {
	className?: string;
	id: string;
	/** The start of the post's words; empty for a post of only pictures. */
	preview: string;
}) {
	const [open, setOpen] = useState(false);
	const [activity, setActivity] = useState<PostActivity | null>(null);
	const [loading, setLoading] = useState(false);
	const [failed, setFailed] = useState(false);

	async function load(page: number) {
		setLoading(true);
		setFailed(false);
		try {
			const next = await apiGet<PostActivity>(postActivityApiPath(id, page));
			setActivity((before) => {
				if (page === 1 || !before) {
					return next;
				}
				const have = new Set(before.items.map((person) => person.handle));
				return {
					...next,
					items: [
						...before.items,
						...next.items.filter((person) => !have.has(person.handle)),
					],
				};
			});
		} catch {
			setFailed(true);
		} finally {
			setLoading(false);
		}
	}

	function change(next: boolean) {
		setOpen(next);
		if (next) {
			load(1);
		}
	}

	const nextPage = (activity?.page ?? 0) + 1;
	return (
		<>
			<button
				className={cn(
					QUIET_LINK,
					"pointer-coarse:min-h-11 rounded-md outline-none focus-visible:ring-2 focus-visible:ring-ring",
					className
				)}
				onClick={() => change(true)}
				type="button"
			>
				View activity
				<ChevronRight aria-hidden="true" className="size-3.5" />
			</button>
			<Credenza onOpenChange={change} open={open}>
				<CredenzaContent className="gap-5 sm:max-h-[calc(100dvh-4rem)] sm:max-w-md sm:overflow-y-auto">
					<CredenzaHeader>
						<CredenzaTitle>Post activity</CredenzaTitle>
						<CredenzaDescription className="sr-only">
							Who liked this post, and its views.
						</CredenzaDescription>
					</CredenzaHeader>
					{preview && (
						// The frame is its own box: a clamp also fills the padding with
						// the next line, and in a full sheet the box may not shrink.
						<div className="shrink-0 rounded-xl border border-border p-3.5">
							<p className="line-clamp-3 break-words text-[14px] text-foreground/75 leading-relaxed">
								{preview}
							</p>
						</div>
					)}
					{activity && (
						<ActivityBody
							activity={activity}
							id={id}
							loading={loading}
							onMore={() => load(nextPage)}
						/>
					)}
					{!(activity || failed) && (
						<p className="text-[14px] text-foreground/55" role="status">
							Loading...
						</p>
					)}
					{failed && (
						<p className="text-[14px] text-foreground/55" role="alert">
							Could not load the activity.{" "}
							<button
								className="font-medium text-foreground underline underline-offset-4"
								onClick={() => load(activity ? nextPage : 1)}
								type="button"
							>
								Try again
							</button>
						</p>
					)}
				</CredenzaContent>
			</Credenza>
		</>
	);
}
