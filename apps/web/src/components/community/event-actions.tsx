"use client";

import type { BuildEvent } from "@updatenight/types";
import { cn } from "@updatenight/ui/lib/utils";
import { Check, ExternalLink, Users } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { CARD, CARD_TEXT } from "@/src/components/community/home-rail-parts";
import {
	PRIMARY_ACTION,
	SECONDARY_ACTION,
	SECTION_TITLE,
} from "@/src/components/gallery/gallery-classes";
import { apiPost } from "@/src/lib/api";
import { problemText } from "@/src/lib/api-error";
import { authClient } from "@/src/lib/auth-client";
import { eventJoins, useLiveState } from "@/src/lib/live-state";

/** How many joined, with a join or leave made in this tab counted in. */
export function EventJoinedCount({ count, id }: { count: number; id: string }) {
	const live = useLiveState(eventJoins, id);
	return <>{live?.participantCount ?? count} joined</>;
}

export function EventActions({
	event,
	isPast,
}: {
	event: BuildEvent;
	isPast: boolean;
}) {
	const { data: session } = authClient.useSession();
	const [mounted, setMounted] = useState(false);
	// A join made in this tab wins over the page Back replays from before it.
	const live = useLiveState(eventJoins, event.id);
	const joined = live?.joined ?? event.joined;
	const participantCount = live?.participantCount ?? event.participantCount;
	const [saving, setSaving] = useState(false);
	const joinLabel = joined ? "You're going" : "Join this event";
	const authenticated = mounted && Boolean(session?.user);

	useEffect(() => {
		setMounted(true);
	}, []);

	async function updateParticipation() {
		if (!authenticated) {
			return;
		}
		if (saving || isPast) {
			return;
		}

		setSaving(true);
		try {
			const action = joined ? "leave" : "join";
			const result = await apiPost<{
				joined: boolean;
				participantCount: number;
			}>(`/api/community/events/${event.id}/${action}`);
			eventJoins.set(event.id, {
				joined: result.joined,
				participantCount: result.participantCount,
			});
			toast.success(
				result.joined ? "You're on the list" : "You left this event"
			);
		} catch (error) {
			toast.error(
				problemText(error, "Could not update your registration. Try again.")
			);
		} finally {
			setSaving(false);
		}
	}

	return (
		<div className={CARD}>
			<div className={`${CARD_TEXT} pt-2.5`}>
				<p className={SECTION_TITLE}>Take part</p>
				<p className="mt-1 flex items-center gap-1.5 text-[13px] text-foreground/60 leading-5">
					<Users className="size-3.5" />
					{participantCount} {participantCount === 1 ? "builder" : "builders"}{" "}
					joined
				</p>
			</div>
			{isPast && (
				<div className="mt-3 flex h-10 items-center justify-center rounded-full bg-background text-[13px] text-foreground/60">
					This event has ended
				</div>
			)}
			{!isPast && authenticated && (
				<button
					className={cn(
						"mt-3 w-full",
						joined ? SECONDARY_ACTION : PRIMARY_ACTION,
						joined && "bg-background"
					)}
					disabled={saving}
					onClick={updateParticipation}
					type="button"
				>
					{joined && <Check className="size-3.5" />}
					{saving ? "Saving..." : joinLabel}
				</button>
			)}
			{!(isPast || authenticated) && (
				<Link
					className={cn("mt-3 w-full", PRIMARY_ACTION)}
					href={`/login?redirect=${encodeURIComponent(`/events/${event.id}`)}`}
				>
					Sign in to join
				</Link>
			)}
			{event.registrationUrl && (
				<a
					className="mt-2.5 mb-1.5 inline-flex w-full items-center justify-center gap-1.5 text-[13px] text-foreground/60 hover:text-foreground"
					href={event.registrationUrl}
					rel="noopener noreferrer"
					target="_blank"
				>
					External registration <ExternalLink className="size-3" />
				</a>
			)}
		</div>
	);
}
