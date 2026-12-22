"use client";

import type { ReactNode } from "react";
import { deletedPosts, useLiveState } from "@/src/lib/live-state";

/** Leaves out a post's row once the viewer has deleted the post here. */
export function HideDeleted({
	children,
	postId,
}: {
	children: ReactNode;
	postId: string;
}) {
	return useLiveState(deletedPosts, postId) ? null : children;
}
