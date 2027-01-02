"use client";

import { useEffect } from "react";
import { ignoreFailedView } from "@/src/lib/ignore-failed-view";
import { trackProfileLink, trackProfileOpen } from "@/src/lib/insight-visit";
import { whenPersonHere } from "@/src/lib/person-signal";

/**
 * Counts one open of a public profile and clicks on its website, for the
 * insights of its owner. Your own profile and a hidden one count nothing.
 * Renders nothing.
 */
export function ProfileVisitTracker({
	handle,
	hidden,
	own,
	websiteUrl,
}: {
	handle: string;
	hidden: boolean;
	own: boolean;
	websiteUrl?: string | null;
}) {
	const counts = !(hidden || own);

	useEffect(() => {
		if (!counts) {
			return;
		}
		return whenPersonHere(() => {
			ignoreFailedView(trackProfileOpen(handle));
		});
	}, [counts, handle]);

	useEffect(() => {
		if (!(counts && websiteUrl && URL.canParse(websiteUrl))) {
			return;
		}
		const website = new URL(websiteUrl).href;
		const onClick = (event: MouseEvent) => {
			// The right button opens a menu, not the link.
			if (event.button > 1 || !(event.target instanceof Element)) {
				return;
			}
			const link = event.target.closest<HTMLAnchorElement>("a[href]");
			if (link?.href === website) {
				ignoreFailedView(trackProfileLink(handle));
			}
		};
		document.addEventListener("click", onClick, true);
		document.addEventListener("auxclick", onClick, true);
		return () => {
			document.removeEventListener("click", onClick, true);
			document.removeEventListener("auxclick", onClick, true);
		};
	}, [counts, handle, websiteUrl]);

	return null;
}
