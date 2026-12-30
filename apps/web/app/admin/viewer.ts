import "server-only";
import type { TwoStepStatus } from "@updatenight/config/two-step";
import { headers } from "next/headers";
import { cache } from "react";
import { ASKED_ADDRESS_HEADER } from "@/src/lib/asked-address";
import { adminReturnPath } from "@/src/lib/auth-return-path";
import { getServerSession } from "@/src/lib/auth-server";
import { serverFetch } from "@/src/lib/server-api";
import { canAccessAdmin } from "./access";

/**
 * The session of the viewer, read once per request and shared by the admin
 * layout and its pages.
 */
export const adminSession = cache(getServerSession);

/**
 * How the two-step sign-in of the viewer stands, or null when it could not be
 * read: then the page opens, and the API still refuses what it has to.
 */
const adminTwoStep = cache(() =>
	serverFetch<TwoStepStatus>("/api/two-step").catch(() => null)
);

/** The admin page that was asked for; proxy.ts passes its address on. */
export async function askedAdminPage(): Promise<string> {
	return adminReturnPath((await headers()).get(ASKED_ADDRESS_HEADER));
}

/** True when the viewer is signed in with the admin role. */
export async function hasAdminRole(): Promise<boolean> {
	const session = await adminSession();
	return Boolean(session?.user && canAccessAdmin(session.user.role ?? "user"));
}

/**
 * The second step an admin still has to set up or to confirm before the
 * admin pages open, or null when nothing is left to do. Ask it only for a
 * viewer with the admin role.
 */
export async function pendingTwoStep(): Promise<TwoStepStatus | null> {
	const status = await adminTwoStep();
	return status?.state === "setup" || status?.state === "confirm"
		? status
		: null;
}

/**
 * True when the viewer is a signed-in admin with nothing left to confirm.
 *
 * Next.js renders a layout and its page at the same time, so the redirect or
 * the notice of app/admin/layout.tsx does not stop the page from running. An
 * admin page that loads data on the server calls this first and renders
 * AdminGate (./two-step-gate.tsx) for anyone else, so a visitor never sends
 * the admin API calls (they would only come back 401 or 403), and an admin
 * gets the second step in place of the page.
 */
export async function isAdminViewer(): Promise<boolean> {
	return (await hasAdminRole()) && (await pendingTwoStep()) === null;
}
