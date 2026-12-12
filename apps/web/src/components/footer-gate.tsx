"use client";

import { usePathname } from "next/navigation";
import type { ReactNode } from "react";

// Full-height app views (chat, admin) end at the viewport; the site footer
// would only push their controls up, so it is left out there. The onboarding
// keeps its Continue bar at the foot of the screen, with nothing under it.
// The sign in pages are one form in the middle of the page and nothing else.
const NO_FOOTER_PREFIXES = [
	"/ai",
	"/admin",
	"/onboarding",
	"/login",
	"/signup",
	"/forgot-password",
	"/reset-password",
	"/device",
];

export function FooterGate({ children }: { children: ReactNode }) {
	const pathname = usePathname() ?? "/";
	const hidden = NO_FOOTER_PREFIXES.some(
		(prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`)
	);
	return hidden ? null : children;
}
