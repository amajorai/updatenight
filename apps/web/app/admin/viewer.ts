import "server-only";
import { cache } from "react";
import { getServerSession } from "@/src/lib/auth-server";
import { canAccessAdmin } from "./access";

/**
 * The session of the viewer, read once per request and shared by the admin
 * layout and its pages.
 */
export const adminSession = cache(getServerSession);

/**
 * True when the viewer is a signed-in admin.
 *
 * Next.js renders a layout and its page at the same time, so the redirect or
 * the notice of app/admin/layout.tsx does not stop the page from running. An
 * admin page that loads data on the server calls this first and renders
 * nothing for anyone else, so a visitor never sends the admin API calls
 * (they would only come back 401 or 403).
 */
export async function isAdminViewer(): Promise<boolean> {
	const session = await adminSession();
	return Boolean(session?.user && canAccessAdmin(session.user.role ?? "user"));
}
