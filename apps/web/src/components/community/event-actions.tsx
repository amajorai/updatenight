"use client";

import type { BuildEvent } from "@updatenight/types";
import { Button } from "@updatenight/ui/components/button";
import { Check, ExternalLink, Users } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { apiPost } from "@/src/lib/api";
import { authClient } from "@/src/lib/auth-client";

export function EventActions({
	event,
	isPast,
}: {
	event: BuildEvent;
	isPast: boolean;
}) {
	const { data: session } = authClient.useSession();
	const [mounted, setMounted] = useState(false);
	const [joined, setJoined] = useState(event.joined);
	const [participantCount, setParticipantCount] = useState(
		event.participantCount
	);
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
			setJoined(result.joined);
			setParticipantCount(result.participantCount);
			toast.success(
				result.joined ? "You're on the list" : "You left this event"
			);
		} catch (error) {
			toast.error(
				error instanceof Error
					? error.message
					: "Could not update registration."
			);
		} finally {
			setSaving(false);
		}
	}

	return (
		<div className="rounded-2xl border border-border/70 bg-card p-5">
			<p className="font-semibold text-sm">Take part</p>
			<p className="mt-1.5 flex items-center gap-1.5 text-foreground/45 text-xs">
				<Users className="size-3.5" />
				{participantCount} {participantCount === 1 ? "builder" : "builders"}{" "}
				joined
			</p>
			{isPast && (
				<div className="mt-4 rounded-xl bg-foreground/5 px-3 py-2.5 text-center font-medium text-foreground/50 text-xs">
					This event has ended
				</div>
			)}
			{!isPast && authenticated && (
				<Button
					className="mt-4 w-full"
					disabled={saving}
					onClick={updateParticipation}
					size="sm"
					variant={joined ? "outline" : "default"}
				>
					{joined && <Check className="size-3.5" />}
					{saving ? "Saving..." : joinLabel}
				</Button>
			)}
			{!(isPast || authenticated) && (
				<Link
					className="mt-4 flex h-9 items-center justify-center rounded-full bg-foreground px-4 font-semibold text-background text-xs hover:opacity-80"
					href={`/login?redirect=${encodeURIComponent(`/events/${event.id}`)}`}
				>
					Sign in to join
				</Link>
			)}
			{event.registrationUrl && (
				<a
					className="mt-3 inline-flex w-full items-center justify-center gap-1.5 text-foreground/55 text-xs hover:text-foreground"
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
