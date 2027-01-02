"use client";

import { usePathname } from "next/navigation";
import Script from "next/script";
import { useEffect, useState } from "react";
import {
	ANALYTICS_EXCLUDE,
	guardAnalytics,
	isTokenPage,
} from "@/src/lib/analytics-guard";
import { whenPersonHere } from "@/src/lib/person-signal";

/**
 * The analytics script of the site, in production only. It is the one
 * place that loads it, so the rules that keep reader tokens away from the
 * analytics host hold everywhere (lib/analytics-guard.ts): the script is
 * not loaded on a page whose address holds a token, and once it is there
 * it sends nothing from such a page.
 *
 * It loads once a person is at the page (lib/person-signal.ts), which keeps
 * the bots that only open the sign in page out of the numbers.
 */
export function AnalyticsScript({ domain }: { domain: string }) {
	const pathname = usePathname();
	const [person, setPerson] = useState(false);
	useEffect(() => whenPersonHere(() => setPerson(true)), []);

	if (
		process.env.NODE_ENV !== "production" ||
		!person ||
		isTokenPage(pathname)
	) {
		return null;
	}
	return (
		<Script
			data-domain={domain}
			data-exclude={ANALYTICS_EXCLUDE}
			defer
			// Runs after the script loaded and again each time this mounts.
			onReady={() =>
				guardAnalytics(
					window as Window & { plausible?: unknown },
					() => window.location.pathname
				)
			}
			// The "exclusions" build is the one that reads data-exclude.
			src="https://data.amajor.ai/js/script.exclusions.outbound-links.js"
			strategy="afterInteractive"
		/>
	);
}
