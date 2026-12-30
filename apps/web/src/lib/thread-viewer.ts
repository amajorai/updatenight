import "server-only";
import type { BuilderPortfolioResult } from "@updatenight/types";
import type { ThreadViewer } from "@/src/components/community/thread/thread-post";
import { serverFetch } from "./server-api";
import { getSessionIfKnown } from "./session-if-known";

async function ownHandle(): Promise<string | null> {
	try {
		const result = await serverFetch<BuilderPortfolioResult>(
			"/api/community/profile/self"
		);
		return result.profile?.handle ?? null;
	} catch {
		return null;
	}
}

/**
 * Who reads a thread, for its reply box and its own posts' menus: null for
 * a visitor. The handle tells their posts apart; it stays null until they
 * set up a builder profile.
 */
export async function getThreadViewer(): Promise<ThreadViewer | null> {
	const session = await getSessionIfKnown();
	if (!session) {
		return null;
	}
	return {
		handle: await ownHandle(),
		id: session.user.id,
		image: session.user.image,
		name: session.user.name || session.user.email,
	};
}
