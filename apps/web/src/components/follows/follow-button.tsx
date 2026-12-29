"use client";

import type { FollowState } from "@updatenight/types";
import { cn } from "@updatenight/ui/lib/utils";
import { useState } from "react";
import { toast } from "sonner";
import { pillClass } from "@/src/components/gallery/gallery-classes";
import { apiDelete, apiPut } from "@/src/lib/api";
import { ApiError } from "@/src/lib/api-error";
import { followApiPath } from "@/src/lib/follows";

/** A small Follow button for a person in a list, for a signed-in reader. */
export function FollowButton({
	className,
	followed: initial,
	handle,
	name,
}: {
	className?: string;
	followed: boolean;
	handle: string;
	name: string;
}) {
	const [followed, setFollowed] = useState(initial);
	const [busy, setBusy] = useState(false);

	async function toggle() {
		const want = !followed;
		const path = followApiPath("person", handle);
		setFollowed(want);
		setBusy(true);
		try {
			const state = await (want
				? apiPut<FollowState>(path)
				: apiDelete<FollowState>(path));
			setFollowed(state.followed);
		} catch (error) {
			setFollowed(!want);
			toast.error(
				error instanceof ApiError && error.status === 429
					? "Too many follows for now. Try again in a while."
					: "Could not change the follow. Try again."
			);
		} finally {
			setBusy(false);
		}
	}

	return (
		<button
			aria-label={followed ? `Following ${name}` : `Follow ${name}`}
			aria-pressed={followed}
			className={cn(
				pillClass(!followed, "font-medium pointer-coarse:min-h-11"),
				className
			)}
			disabled={busy}
			onClick={toggle}
			type="button"
		>
			{followed ? "Following" : "Follow"}
		</button>
	);
}
