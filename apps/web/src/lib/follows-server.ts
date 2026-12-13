import "server-only";
import type { FollowListResult, FollowTargetKind } from "@updatenight/types";
import { notFound } from "next/navigation";
import { isNotFoundError } from "@/src/lib/api-error";
import { followApiPath } from "@/src/lib/follows";
import { serverFetch } from "@/src/lib/server-api";

/**
 * One page of a followers or following list. A person or publisher that
 * does not exist (or a private profile) is the page's 404.
 */
export async function loadFollowList(
	kind: FollowTargetKind,
	key: string,
	list: "followers" | "following",
	page: number
): Promise<FollowListResult> {
	try {
		return await serverFetch<FollowListResult>(
			`${followApiPath(kind, key)}/${list}?page=${page}`
		);
	} catch (error) {
		if (isNotFoundError(error)) {
			notFound();
		}
		throw error;
	}
}
