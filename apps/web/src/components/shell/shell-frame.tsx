"use client";

import type { ReactNode } from "react";
import { isBarePage } from "@/src/lib/nav";
import { useShellPathname } from "@/src/lib/page-under-dialog";

function shellOf(pathname: string): "admin" | "bare" | "site" {
	if (pathname.startsWith("/admin")) {
		return "admin";
	}
	return isBarePage(pathname) ? "bare" : "site";
}

/**
 * The frame under the invite banner. It says which shell a page is in, so
 * the layout can style each without knowing the path: `admin` keeps its
 * header and its own sidebar, `site` is the rail on the left with no header,
 * and `bare` is a page that is one form with nothing around it.
 */
export function ShellFrame({ children }: { children: ReactNode }) {
	const pathname = useShellPathname();
	return (
		<div
			className="group/shell relative flex flex-1 flex-col overflow-hidden"
			data-shell={shellOf(pathname)}
		>
			{children}
		</div>
	);
}
