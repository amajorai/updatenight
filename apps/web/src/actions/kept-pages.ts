"use server";

import { forgetKeptPages } from "@/src/lib/server-action";

/**
 * For a change the browser sent to the API itself (a save, an unsave): drops
 * the pages the router kept, so Back to the library shows it as it is now.
 */
// biome-ignore lint/suspicious/useAwait: a server action must be async
export async function forgetKeptPagesAction(): Promise<void> {
	forgetKeptPages();
}
