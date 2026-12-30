"use client";

import type { ReactNode } from "react";
import { gonePosts, useLiveState } from "@/src/lib/live-state";

/** Leaves out a post's row once the viewer deleted or reported the post here. */
export function HideDeleted({
	children,
	postId,
}: {
	children: ReactNode;
	postId: string;
}) {
	return useLiveState(gonePosts, postId) ? null : children;
}
