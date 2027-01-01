"use client";

import {
	type FollowState,
	type FollowTargetKind,
	isFollowTopicKind,
} from "@updatenight/types";
import { cn } from "@updatenight/ui/lib/utils";
import { BarChart3, Check, Plus } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { forgetKeptPagesAction } from "@/src/actions/kept-pages";
import { loginHref } from "@/src/components/community/thread/thread-model";
import {
	PRIMARY_ACTION,
	SECONDARY_ACTION,
} from "@/src/components/gallery/gallery-classes";
import { apiDelete, apiGet, apiPut } from "@/src/lib/api";
import { ApiError } from "@/src/lib/api-error";
import {
	followApiPath,
	followersLabel,
	followersPath,
	followingLabel,
	followingPath,
	followPagePath,
	followStatsPath,
	optimisticFollow,
} from "@/src/lib/follows";
import { withVia } from "@/src/lib/post-via";
import { useViewer } from "@/src/lib/use-viewer";
import { TopicDaily } from "./topic-daily";

const COUNT_LINK =
	"text-foreground/60 tabular-nums underline-offset-4 outline-none transition-colors hover:text-foreground hover:underline focus-visible:underline";

/** Where signing in leads back to. A category has several pages. */
function returnPath(kind: FollowTargetKind, targetKey: string): string {
	return isFollowTopicKind(kind)
		? `${window.location.pathname}${window.location.search}`
		: followPagePath(kind, targetKey);
}

const failureText = (error: unknown) =>
	error instanceof ApiError && error.status === 429
		? "Too many follows for now. Try again in a while."
		: "Could not change the follow. Try again.";

/**
 * One follow, for every Follow button: its state as the viewer sees it, and
 * the press that changes it at once and puts it back when the server says
 * no. A visitor is sent to sign in.
 */
export function useFollow({
	initial,
	known = false,
	kind,
	onSaved,
	signedInHint,
	targetKey,
}: {
	/** The state to start from, null when it is not known yet. */
	initial: FollowState | null;
	/** `initial` is the viewer's own state: do not read it again. */
	known?: boolean;
	kind: FollowTargetKind;
	/** After the server has saved a press. */
	onSaved?: () => void;
	signedInHint: boolean;
	/** The handle of a person, the slug of a publisher, or a topic's key. */
	targetKey: string;
}) {
	const router = useRouter();
	const { signedIn } = useViewer(signedInHint);
	const [state, setState] = useState<FollowState | null>(initial);
	const [busy, setBusy] = useState(false);
	// A read that started before a press says nothing about after it.
	const presses = useRef(0);
	const path = followApiPath(kind, targetKey);

	// The page may be cached without the viewer, so the viewer's own state
	// (followed, own) is read from the browser once the session is known.
	useEffect(() => {
		if (known) {
			return;
		}
		let live = true;
		const at = presses.current;
		apiGet<FollowState>(path)
			.then((next) => {
				if (live && presses.current === at) {
					setState(next);
				}
			})
			.catch(() => {
				// The rendered counts stay.
			});
		return () => {
			live = false;
		};
	}, [known, path, signedIn]);

	async function toggle() {
		if (!state || busy) {
			return;
		}
		const returnTo = returnPath(kind, targetKey);
		if (!signedIn) {
			router.push(loginHref(returnTo));
			return;
		}
		const before = state;
		presses.current += 1;
		const want = !before.followed;
		setState(optimisticFollow(before, want));
		setBusy(true);
		// A person followed right after their post counts for that post.
		const putPath = kind === "person" ? withVia(path, targetKey) : path;
		try {
			setState(
				await (want
					? apiPut<FollowState>(putPath)
					: apiDelete<FollowState>(path))
			);
			onSaved?.();
		} catch (error) {
			setState(before);
			if (error instanceof ApiError && error.status === 401) {
				router.push(loginHref(returnTo));
				return;
			}
			toast.error(failureText(error));
		} finally {
			setBusy(false);
		}
	}

	return { busy, state, toggle };
}

/** Back to a list of follows shows it as it is now. */
export function forgetLists() {
	forgetKeptPagesAction().catch(() => undefined);
}

/**
 * The Follow button of the page of a person, a publisher or a topic with its
 * follower (and, for a person, following) counts. A visitor is sent to sign
 * in. The owner sees a Stats link in place of the button, and the follower of
 * a topic the switch for its daily summary.
 */
export function FollowBar({
	className,
	initial,
	kind,
	signedInHint,
	targetKey,
}: {
	className?: string;
	/** The state the page was rendered with, null when it could not load. */
	initial: FollowState | null;
	kind: FollowTargetKind;
	signedInHint: boolean;
	/** The handle of a person, the slug of a publisher, or a topic's key. */
	targetKey: string;
}) {
	const { busy, state, toggle } = useFollow({
		initial,
		kind,
		onSaved: forgetLists,
		signedInHint,
		targetKey,
	});

	const topic = isFollowTopicKind(kind) ? kind : null;
	if (!state) {
		// The page of a topic is made without the state: keep the place.
		return topic ? (
			<span
				aria-hidden="true"
				className={cn(PRIMARY_ACTION, "invisible", className)}
			>
				Follow
			</span>
		) : null;
	}

	return (
		<div
			className={cn("flex flex-wrap items-center gap-x-4 gap-y-2", className)}
		>
			{state.own ? (
				<Link
					className={SECONDARY_ACTION}
					href={followStatsPath(kind, targetKey)}
				>
					<BarChart3 aria-hidden="true" className="size-4" />
					Stats
				</Link>
			) : (
				<button
					aria-busy={busy}
					aria-pressed={state.followed}
					className={state.followed ? SECONDARY_ACTION : PRIMARY_ACTION}
					onClick={toggle}
					type="button"
				>
					{state.followed ? (
						<Check aria-hidden="true" className="size-4" />
					) : (
						<Plus aria-hidden="true" className="size-4" />
					)}
					{state.followed ? "Following" : "Follow"}
				</button>
			)}
			{/* A count shows once it is above zero. */}
			{(state.followers > 0 || (state.following ?? 0) > 0) && (
				<p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[14px]">
					{state.followers > 0 && !topic && (
						<Link className={COUNT_LINK} href={followersPath(kind, targetKey)}>
							{followersLabel(state.followers)}
						</Link>
					)}
					{state.followers > 0 && topic && (
						<span className="text-foreground/60 tabular-nums">
							{followersLabel(state.followers)}
						</span>
					)}
					{(state.following ?? 0) > 0 && (
						<Link className={COUNT_LINK} href={followingPath(targetKey)}>
							{followingLabel(state.following ?? 0)}
						</Link>
					)}
				</p>
			)}
			{topic && state.followed && state.daily !== undefined && (
				<TopicDaily
					initial={state.daily}
					// A later read from the server wins over the first one.
					key={String(state.daily)}
					kind={topic}
					onSaved={forgetLists}
					targetKey={targetKey}
				/>
			)}
		</div>
	);
}
