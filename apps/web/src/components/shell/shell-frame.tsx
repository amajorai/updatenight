"use client";

import { usePathname } from "next/navigation";
import type { ReactNode } from "react";

/**
 * The frame under the invite banner. It says which shell a page is in, so
 * the layout can style both without knowing the path: `admin` keeps its
 * header and its own sidebar, `site` is the rail on the left with no header.
 */
export function ShellFrame({ children }: { children: ReactNode }) {
	const pathname = usePathname() ?? "/";
	return (
		<div
			className="group/shell relative flex flex-1 flex-col overflow-hidden"
			data-shell={pathname.startsWith("/admin") ? "admin" : "site"}
		>
			{children}
		</div>
	);
}
