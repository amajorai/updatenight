import "server-only";
import type { TwoStepStatus } from "@updatenight/config/two-step";
import { redirect } from "next/navigation";
import { cache } from "react";
import { TWO_STEP_ADMIN_SETUP_HREF } from "@/src/components/two-step/two-step-paths";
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

/**
 * Sends an admin who has to set up two-step sign-in, or to confirm with it,
 * to the page for that. The layout and the pages both call it, because they
 * render at the same time. Call it only for a viewer with the admin role.
 */
export async function passTwoStep(): Promise<TwoStepStatus | null> {
	const status = await adminTwoStep();
	if (status?.state === "setup" || status?.state === "confirm") {
		redirect(TWO_STEP_ADMIN_SETUP_HREF);
	}
	return status;
}

/**
 * True when the viewer is a signed-in admin.
 *
 * Next.js renders a layout and its page at the same time, so the redirect or
 * the notice of app/admin/layout.tsx does not stop the page from running. An
 * admin page that loads data on the server calls this first and renders
 * nothing for anyone else, so a visitor never sends the admin API calls
 * (they would only come back 401 or 403). An admin who still has to do the
 * second step is sent to it.
 */
export async function isAdminViewer(): Promise<boolean> {
	const session = await adminSession();
	if (!(session?.user && canAccessAdmin(session.user.role ?? "user"))) {
		return false;
	}
	await passTwoStep();
	return true;
}
