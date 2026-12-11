import "server-only";
import type { Leaderboard } from "@/src/lib/usage";

/**
 * Whether the leaderboard has anybody on it: at least one person who chose
 * to be on it and has synced a day. Until then the site shows no link to it
 * and /leaderboard is a 404, so nobody lands on an empty board.
 *
 * Every page of the site asks (the rail is in the root layout), so the answer
 * is kept for a minute in this server process and the read gives up after a
 * short wait. When the API cannot answer, the board counts as closed.
 */
const KEEP_MS = 60_000;
const WAIT_MS = 1500;

let known: { at: number; open: boolean } | null = null;
let pending: Promise<boolean> | null = null;

async function askApi(): Promise<boolean> {
	try {
		const res = await fetch(
			`${process.env.NEXT_PUBLIC_SERVER_URL}/api/usage/leaderboard?limit=1&period=all`,
			{ cache: "no-store", signal: AbortSignal.timeout(WAIT_MS) }
		);
		if (!res.ok) {
			return false;
		}
		const board = (await res.json()) as Pick<Leaderboard, "count">;
		return board.count > 0;
	} catch {
		return false;
	}
}

export async function isLeaderboardOpen(): Promise<boolean> {
	if (known && Date.now() - known.at < KEEP_MS) {
		return known.open;
	}
	pending ??= askApi().then((open) => {
		known = { at: Date.now(), open };
		pending = null;
		return open;
	});
	return await pending;
}
