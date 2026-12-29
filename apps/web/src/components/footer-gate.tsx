"use client";

import type { ReactNode } from "react";
import { isBarePage } from "@/src/lib/nav";
import { useShellPathname } from "@/src/lib/page-under-dialog";

// Full-height app views (chat, admin) end at the viewport; the site footer
// would only push their controls up, so it is left out there. The onboarding
// keeps its Continue bar at the foot of the screen, with nothing under it.
// A conversation has its writing field there.
// The bare pages (sign in and the like) are one form and nothing else.
const NO_FOOTER_PREFIXES = ["/ai", "/admin", "/messages", "/onboarding"];

export function FooterGate({ children }: { children: ReactNode }) {
	const pathname = useShellPathname();
	const hidden =
		isBarePage(pathname) ||
		NO_FOOTER_PREFIXES.some(
			(prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`)
		);
	return hidden ? null : children;
}
