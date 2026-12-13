"use client";

import { usePathname } from "next/navigation";
import Script from "next/script";
import {
	ANALYTICS_EXCLUDE,
	guardAnalytics,
	isTokenPage,
} from "@/src/lib/analytics-guard";

/**
 * The analytics script of the site, in production only. It is the one
 * place that loads it, so the rules that keep reader tokens away from the
 * analytics host hold everywhere (lib/analytics-guard.ts): the script is
 * not loaded on a page whose address holds a token, and once it is there
 * it sends nothing from such a page.
 */
export function AnalyticsScript({ domain }: { domain: string }) {
	const pathname = usePathname();
	if (process.env.NODE_ENV !== "production" || isTokenPage(pathname)) {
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
