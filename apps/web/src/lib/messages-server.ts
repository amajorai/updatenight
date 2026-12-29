import "server-only";
import { notFound, redirect } from "next/navigation";
import { getServerSession } from "@/src/lib/auth-server";

/**
 * Whether direct messages are on, as the API says it in its capabilities.
 * The profile page and the message pages ask on every render, so the answer
 * is kept for a minute in this server process and the read gives up after a
 * short wait. When the API cannot answer, they count as off.
 */
const KEEP_MS = 60_000;
const WAIT_MS = 1500;

let known: { at: number; on: boolean } | null = null;
let pending: Promise<boolean> | null = null;

async function askApi(): Promise<boolean> {
	try {
		const res = await fetch(
			`${process.env.NEXT_PUBLIC_SERVER_URL}/api/capabilities`,
			{ cache: "no-store", signal: AbortSignal.timeout(WAIT_MS) }
		);
		if (!res.ok) {
			return false;
		}
		const answer = (await res.json()) as { directMessages?: boolean };
		return answer.directMessages === true;
	} catch {
		return false;
	}
}

export async function areMessagesOn(): Promise<boolean> {
	if (known && Date.now() - known.at < KEEP_MS) {
		return known.on;
	}
	pending ??= askApi().then((on) => {
		known = { at: Date.now(), on };
		pending = null;
		return on;
	});
	return await pending;
}

/**
 * Lets only a signed-in person open a message page: a 404 while direct
 * messages are off, and a visitor signs in first and comes back to `page`.
 */
export async function requireMessages(page: string): Promise<void> {
	const [on, session] = await Promise.all([
		areMessagesOn(),
		getServerSession(),
	]);
	if (!on) {
		notFound();
	}
	if (!session) {
		redirect(`/login?redirect=${encodeURIComponent(page)}`);
	}
}
